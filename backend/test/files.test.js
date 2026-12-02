// Photos, videos and documents sent with reports.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { env } from "../src/config/env.js";
import { ROLE } from "../src/config/permissions.js";
import { startSuite } from "./helpers.js";

const { api, userWithRole, starters, stop, pool, baseUrl } = await startSuite();
after(async () => {
  await fs.rm(env.storageDir, { recursive: true, force: true });
  await stop();
});

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
const PDF = Buffer.from("%PDF-1.4\n%test\n");
// an MP4 starts with a box size and "ftyp"
const MP4 = Buffer.concat([Buffer.from([0x00, 0x00, 0x00, 0x18]), Buffer.from("ftypmp42"), Buffer.alloc(1000, 7)]);

async function upload(name, bytes, type, token) {
  const form = new FormData();
  form.set("file", new Blob([bytes], { type }), name);
  const res = await fetch(`${baseUrl}/files`, { method: "POST", body: form, headers: token ? { Authorization: `Bearer ${token}` } : {} });
  return { status: res.status, body: await res.json().catch(() => null) };
}
const claim = (...files) => files.map((f) => ({ id: f.id, claimToken: f.claimToken }));

let police;
let key;
let reportId;
let photo;
let video;
let ids;

before(async () => {
  ids = await starters();
  police = await userWithRole("officer", ROLE.AGENT, { serviceId: ids.service.police });
});

test("uploads are checked by what they really are", async () => {
  const ok = await upload("crash.png", PNG, "image/png");
  assert.equal(ok.status, 201);
  assert.match(ok.body.file.id, /^[\w-]{32}$/);
  assert.equal(ok.body.file.isImage, true);
  assert.ok(ok.body.file.claimToken);
  photo = ok.body.file;

  const clip = await upload("scene.mp4", MP4, "video/mp4");
  assert.equal(clip.status, 201);
  assert.equal(clip.body.file.isVideo, true);
  video = clip.body.file;

  assert.equal((await upload("fake.mp4", Buffer.from("not a video at all"), "video/mp4")).status, 400);
  const fake = await upload("virus.png", Buffer.from("MZ this is an exe"), "image/png");
  assert.equal(fake.status, 400);
  assert.match(fake.body.message, /not really a \.png/);
  assert.equal((await upload("tool.exe", Buffer.from("MZ"), "application/octet-stream")).status, 400);
  assert.equal((await upload("logo.svg", Buffer.from("<svg onload=alert(1)>"), "image/svg+xml")).status, 400);
  const big = await upload("big.pdf", Buffer.concat([PDF, Buffer.alloc(env.maxUploadMb * 1024 * 1024)]), "application/pdf");
  assert.equal(big.status, 400);
});

test("files are served by their address: images and videos inline, others as downloads, never as pages", async () => {
  const res = await fetch(`${baseUrl}/files/${photo.id}`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "image/png");
  assert.match(res.headers.get("content-disposition"), /^inline/);
  assert.match(res.headers.get("content-security-policy"), /sandbox/);
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");

  const pdf = (await upload("statement.pdf", PDF, "application/pdf")).body.file;
  const download = await fetch(`${baseUrl}/files/${pdf.id}`);
  assert.match(download.headers.get("content-disposition"), /^attachment; filename\*=UTF-8''statement\.pdf/);
  assert.equal((await fetch(`${baseUrl}/files/${"x".repeat(32)}`)).status, 404);
});

test("videos are served in parts, as phones ask for them", async () => {
  const whole = await fetch(`${baseUrl}/files/${video.id}`);
  assert.equal(whole.headers.get("accept-ranges"), "bytes");
  assert.match(whole.headers.get("content-disposition"), /^inline/);

  const part = await fetch(`${baseUrl}/files/${video.id}`, { headers: { Range: "bytes=0-11" } });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get("content-range"), `bytes 0-11/${MP4.length}`);
  assert.equal(Buffer.from(await part.arrayBuffer()).subarray(4, 8).toString(), "ftyp");

  const tail = await fetch(`${baseUrl}/files/${video.id}`, { headers: { Range: "bytes=-10" } });
  assert.equal(tail.status, 206);
  assert.equal((await tail.arrayBuffer()).byteLength, 10);

  const beyond = await fetch(`${baseUrl}/files/${video.id}`, { headers: { Range: `bytes=${MP4.length + 5}-` } });
  assert.equal(beyond.status, 416);
});

test("a report is sent with a photo and a video", async () => {
  const res = await api("POST", "/public/reports", {
    body: { typeId: ids.type.Collision, severity: "minor", latitude: -1.9441, longitude: 30.0619, attachments: claim(photo, video) },
  });
  assert.equal(res.status, 201);
  key = res.body.key;
  assert.deepEqual(res.body.report.attachments.map((a) => a.name), ["crash.png", "scene.mp4"]);
  [{ id: reportId }] = (await pool.query("SELECT id FROM reports WHERE visitor_key = ?", [key]))[0];
});

test("an upload is claimed once, with its token", async () => {
  const again = await api("POST", `/public/reports/${key}/messages`, { body: { comment: "Same photo again", attachments: claim(photo) } });
  assert.equal(again.status, 400);
  const fresh = (await upload("more.png", PNG, "image/png")).body.file;
  const wrongToken = await api("POST", `/public/reports/${key}/messages`, { body: { comment: "Hi", attachments: [{ id: fresh.id, claimToken: "nope" }] } });
  assert.equal(wrongToken.status, 400);
  const tooMany = await api("POST", `/public/reports/${key}/messages`, {
    body: { comment: "Hi", attachments: Array.from({ length: 11 }, () => ({ id: fresh.id, claimToken: fresh.claimToken })) },
  });
  assert.equal(tooMany.status, 400);
});

test("files on an internal note stay with staff; files on a reply reach the reporter", async () => {
  const noteFile = (await upload("plates.png", PNG, "image/png", police.token)).body.file;
  const replyFile = (await upload("form.pdf", PDF, "application/pdf", police.token)).body.file;
  const note = await api("POST", `/admin/reports/${reportId}/updates`, { token: police.token, body: { comment: "Number plates recorded", attachments: claim(noteFile) } });
  assert.equal(note.status, 201);
  assert.deepEqual(note.body.updates.at(-1).attachments.map((a) => a.name), ["plates.png"]);
  assert.deepEqual(note.body.report.attachments.map((a) => a.name), ["crash.png", "scene.mp4"]);

  await api("POST", `/admin/reports/${reportId}/updates`, { token: police.token, body: { comment: "Fill in this form for insurance.", reply: true, attachments: claim(replyFile) } });

  const reporterView = await api("GET", `/public/reports/${key}`);
  assert.deepEqual(reporterView.body.messages.flatMap((m) => m.attachments.map((a) => a.name)), ["form.pdf"]);
  assert.equal(JSON.stringify(reporterView.body).includes(noteFile.id), false);
  assert.equal(reporterView.body.messages.at(-1).author, "Traffic police");
});

test("a message that is only photos counts; an empty one does not", async () => {
  const img = (await upload("photo.png", PNG, "image/png")).body.file;
  const onlyImage = await api("POST", `/public/reports/${key}/messages`, { body: { comment: "", attachments: claim(img) } });
  assert.equal(onlyImage.status, 201);
  assert.equal(onlyImage.body.messages.at(-1).comment, "Sent more photos or videos");
  assert.equal((await api("POST", `/public/reports/${key}/messages`, { body: { comment: "  " } })).status, 400);
});

test("uploads nobody claims are removed after a day", async () => {
  const { sweepUnclaimed } = await import("../src/services/attachments.js");
  const stale = (await upload("old.png", PNG, "image/png")).body.file;
  await pool.query("UPDATE report_attachments SET created_at = UTC_TIMESTAMP() - INTERVAL 2 DAY WHERE public_key = ?", [stale.id]);
  assert.ok((await sweepUnclaimed()) >= 1);
  assert.equal((await fetch(`${baseUrl}/files/${stale.id}`)).status, 404);
  // claimed files stay
  assert.equal((await fetch(`${baseUrl}/files/${photo.id}`)).status, 200);
});
