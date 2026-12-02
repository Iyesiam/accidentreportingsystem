import crypto from "node:crypto";
import path from "node:path";
import { env } from "../config/env.js";
import { pool, placeholders } from "../db/pool.js";
import { newFileName, removeFile, saveFile } from "../storage/files.js";
import { HttpError } from "../utils/http.js";

// Photos, videos and documents sent with reports. Uploaded one at a time (POST /files), each is
// checked by what it really is, not by its name: the first bytes must match
// the type its extension claims. Then the message that uses it claims it
// with the token handed out at upload.

export const MAX_ATTACHMENTS = 10;

// What may be sent, by extension: the type to serve it as, and how to recognise it
const KINDS = {
  png: { mime: "image/png", image: true, magic: [[0x89, 0x50, 0x4e, 0x47]] },
  jpg: { mime: "image/jpeg", image: true, magic: [[0xff, 0xd8, 0xff]] },
  jpeg: { mime: "image/jpeg", image: true, magic: [[0xff, 0xd8, 0xff]] },
  gif: { mime: "image/gif", image: true, magic: [[0x47, 0x49, 0x46, 0x38]] },
  webp: { mime: "image/webp", image: true, magic: [[0x52, 0x49, 0x46, 0x46]] },
  // videos from phones: MP4 and MOV start with a size then "ftyp"; WebM with the EBML header
  mp4: { mime: "video/mp4", video: true, ftyp: true },
  m4v: { mime: "video/mp4", video: true, ftyp: true },
  mov: { mime: "video/quicktime", video: true, ftyp: true },
  "3gp": { mime: "video/3gpp", video: true, ftyp: true },
  webm: { mime: "video/webm", video: true, magic: [[0x1a, 0x45, 0xdf, 0xa3]] },
  pdf: { mime: "application/pdf", magic: [[0x25, 0x50, 0x44, 0x46]] },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", magic: [[0x50, 0x4b, 0x03, 0x04]] },
  xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", magic: [[0x50, 0x4b, 0x03, 0x04]] },
  pptx: { mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", magic: [[0x50, 0x4b, 0x03, 0x04]] },
  doc: { mime: "application/msword", magic: [[0xd0, 0xcf, 0x11, 0xe0]] },
  xls: { mime: "application/vnd.ms-excel", magic: [[0xd0, 0xcf, 0x11, 0xe0]] },
  ppt: { mime: "application/vnd.ms-powerpoint", magic: [[0xd0, 0xcf, 0x11, 0xe0]] },
  txt: { mime: "text/plain; charset=utf-8", text: true },
  csv: { mime: "text/csv; charset=utf-8", text: true },
};
export const ALLOWED_EXTENSIONS = Object.keys(KINDS);

const startsWith = (buffer, bytes) => bytes.every((b, i) => buffer[i] === b);

/** The kind of an uploaded file, or an error a person can act on. */
function recognise(originalName, buffer) {
  const extension = path.extname(originalName).slice(1).toLowerCase();
  const kind = KINDS[extension];
  if (!kind) throw new HttpError(400, `This type of file cannot be sent. Allowed: ${ALLOWED_EXTENSIONS.join(", ")}`);
  if (buffer.length === 0) throw new HttpError(400, "The file is empty");
  const genuine = kind.text
    ? !buffer.subarray(0, 8000).includes(0)
    : kind.ftyp
      ? buffer.subarray(4, 8).toString("latin1") === "ftyp"
      : kind.magic.some((m) => startsWith(buffer, m));
  // a webp is RIFF....WEBP
  const webpOk = extension !== "webp" || buffer.subarray(8, 12).toString("latin1") === "WEBP";
  if (!genuine || !webpOk) throw new HttpError(400, `"${originalName}" is not really a .${extension} file`);
  return { extension: extension === "jpeg" ? "jpg" : extension, ...kind };
}

const hash = (token) => crypto.createHash("sha256").update(String(token)).digest("hex");
const cleanName = (name) =>
  String(name)
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f/\\]/g, "")
    .trim()
    .slice(-200) || "file";

/** Public description of a stored file. */
export const publicAttachment = (row) => ({
  id: row.publicKey,
  name: row.originalName,
  mimeType: row.mimeType,
  size: Number(row.sizeBytes),
  isImage: !!row.isImage,
  isVideo: !!row.isVideo,
  url: `/api/files/${row.publicKey}`,
});

const SELECT = `SELECT id, public_key AS publicKey, report_id AS reportId, update_id AS updateId, storage_file AS storageFile,
  original_name AS originalName, mime_type AS mimeType, size_bytes AS sizeBytes, is_image AS isImage, is_video AS isVideo, created_at AS createdAt
  FROM report_attachments`;

/** Checks and stores an upload; returns it with the claim token the uploader keeps. */
export async function storeUpload({ originalname, buffer }, uploadedBy) {
  const name = cleanName(originalname);
  const kind = recognise(name, buffer);
  const storageFile = newFileName(kind.extension);
  const publicKey = crypto.randomBytes(24).toString("base64url");
  const claimToken = crypto.randomBytes(24).toString("base64url");
  await saveFile(storageFile, buffer);
  try {
    await pool.execute(
      `INSERT INTO report_attachments (public_key, claim_token_hash, storage_file, original_name, mime_type, size_bytes, is_image, is_video, uploaded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [publicKey, hash(claimToken), storageFile, name, kind.mime, buffer.length, kind.image ? 1 : 0, kind.video ? 1 : 0, uploadedBy ?? null],
    );
  } catch (err) {
    await removeFile(storageFile).catch(() => {});
    throw err;
  }
  return { ...publicAttachment({ publicKey, originalName: name, mimeType: kind.mime, sizeBytes: buffer.length, isImage: kind.image, isVideo: kind.video }), claimToken };
}

/**
 * The attachments a message sends: [{ id, claimToken }] from the form. Each
 * must be an upload of the last day that nothing has claimed yet. Returns the
 * row ids, to claim inside the message's transaction.
 */
export async function parseAttachments(value) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new HttpError(400, "attachments must be a list");
  if (value.length > MAX_ATTACHMENTS) throw new HttpError(400, `At most ${MAX_ATTACHMENTS} files per message`);
  const ids = [];
  for (const item of value) {
    const key = String(item?.id ?? "");
    const [[row]] = await pool.execute(
      "SELECT id, claim_token_hash AS tokenHash, report_id AS reportId, created_at AS createdAt FROM report_attachments WHERE public_key = ?",
      [key],
    );
    const fresh = row && Date.now() - new Date(row.createdAt).getTime() < 24 * 3600_000;
    if (!row || row.reportId || !fresh || row.tokenHash !== hash(item?.claimToken ?? "")) {
      throw new HttpError(400, "One of the files could not be attached. Upload it again.");
    }
    if (!ids.includes(row.id)) ids.push(row.id);
  }
  return ids;
}

/** Gives the uploads to a report (and one of its updates). Call inside the message's transaction. */
export async function claimAttachments(db, ids, reportId, updateId = null) {
  if (ids.length === 0) return;
  await db.execute(
    `UPDATE report_attachments SET report_id = ?, update_id = ?, attached_at = UTC_TIMESTAMP()
     WHERE id IN (${placeholders(ids)}) AND report_id IS NULL`,
    [reportId, updateId, ...ids],
  );
}

/** A report's files, grouped: { report: [...], byUpdate: Map(updateId → [...]) }. */
export async function attachmentsOf(reportId) {
  const [rows] = await pool.execute(`${SELECT} WHERE report_id = ? ORDER BY id`, [reportId]);
  const report = [];
  const byUpdate = new Map();
  for (const row of rows) {
    if (row.updateId) {
      if (!byUpdate.has(row.updateId)) byUpdate.set(row.updateId, []);
      byUpdate.get(row.updateId).push(publicAttachment(row));
    } else report.push(publicAttachment(row));
  }
  return { report, byUpdate };
}

/** A stored file by its address. */
export async function findAttachment(publicKey) {
  if (!/^[\w-]{32}$/.test(publicKey)) return null;
  const [[row]] = await pool.execute(`${SELECT} WHERE public_key = ?`, [publicKey]);
  return row ?? null;
}

/** Removes uploads nobody claimed within a day. Returns how many. */
export async function sweepUnclaimed() {
  const [rows] = await pool.execute(
    "SELECT id, storage_file AS storageFile FROM report_attachments WHERE report_id IS NULL AND created_at < UTC_TIMESTAMP() - INTERVAL 1 DAY LIMIT 500",
  );
  for (const row of rows) {
    await removeFile(row.storageFile).catch(() => {});
    await pool.execute("DELETE FROM report_attachments WHERE id = ?", [row.id]);
  }
  return rows.length;
}

/** Runs the sweep now and every hour. */
export function startUploadSweeper() {
  const run = () => sweepUnclaimed().catch((err) => console.error("uploads sweep:", err.message));
  run();
  return setInterval(run, 3600_000).unref();
}

export const maxUploadBytes = () => env.maxUploadMb * 1024 * 1024;

/** The report and its updates with their files: report.attachments, and each update's attachments. */
export async function withAttachments(report, updates) {
  const { report: own, byUpdate } = await attachmentsOf(report.id);
  return { report: { ...report, attachments: own }, updates: updates.map((u) => ({ ...u, attachments: byUpdate.get(u.id) ?? [] })) };
}
