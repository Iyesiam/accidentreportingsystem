// Reporting an accident, routing it to services, and each service's work on it.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { ROLE } from "../src/config/permissions.js";
import { PASSWORD, startSuite } from "./helpers.js";

const { api, userWithRole, starters, stop, pool } = await startSuite();
after(stop);

// Kigali, around the city centre
const HERE = { latitude: -1.944072, longitude: 30.061885 };
const near = (metres) => ({ latitude: HERE.latitude + metres / 111_320, longitude: HERE.longitude });

let ids;
let admin;
let police;
let police2;
let medic;
let reporter;
let minor;
let serious;

before(async () => {
  ids = await starters();
  admin = await userWithRole("controller", ROLE.ADMIN);
  police = await userWithRole("officer", ROLE.AGENT, { serviceId: ids.service.police });
  police2 = await userWithRole("sergeant", ROLE.AGENT, { serviceId: ids.service.police });
  medic = await userWithRole("medic", ROLE.AGENT, { serviceId: ids.service.medical });
  // a reporter with an account (the first sign-up would be the super admin, so make the owner first)
  await userWithRole("owner", ROLE.SUPER_ADMIN);
  const signup = await api("POST", "/auth/register", { body: { email: "rita@roadalert.test", password: PASSWORD, fullName: "Rita Reporter", phone: "+250788111222" } });
  reporter = { id: signup.body.user.id, token: signup.body.token };
});

const send = (body, token) => api("POST", "/public/reports", { token, body: { typeId: ids.type.Collision, severity: "minor", ...HERE, ...body } });
const staffView = (id, who) => api("GET", `/admin/reports/${id}`, { token: who.token });
const move = (id, service, status, who, comment) => api("PUT", `/admin/reports/${id}/dispatches/${ids.service[service]}`, { token: who.token, body: { status, comment } });

test("reporters choose from the active accident types", async () => {
  const res = await api("GET", "/public/types");
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.types.map((t) => t.name).slice(0, 3), ["Collision", "Motorcycle", "Pedestrian hit"]);
  assert.ok(res.body.types.every((t) => t.icon));
});

test("anyone can report without an account; a minor collision goes to the police only", async () => {
  const res = await send({ place: "KN 3 Rd near the roundabout", name: "Passer-by", phone: "0788 555 444", description: "Two cars touched, nobody hurt" });
  assert.equal(res.status, 201);
  assert.match(res.body.key, /^[\w-]{32}$/);
  assert.match(res.body.report.reference, /^RA[A-Z2-9]{6}$/);
  assert.equal(res.body.message, "Sent to Traffic police");
  assert.deepEqual(res.body.report.services.map((s) => [s.name, s.statusLabel]), [["Traffic police", "Alerted"]]);
  assert.equal(res.body.report.statusLabel, "Received: alerting help");
  assert.equal(res.body.report.steps[0].key, "received");
  assert.ok(res.body.report.steps[0].at);
  assert.equal(res.body.report.steps[1].at, null);
  minor = { key: res.body.key, reference: res.body.report.reference };
  [{ id: minor.id }] = (await pool.query("SELECT id FROM reports WHERE visitor_key = ?", [minor.key]))[0];
});

test("someone hurt or trapped brings the ambulance and fire and rescue too", async () => {
  const res = await send({ typeId: ids.type.Motorcycle, severity: "severe", injuredCount: 2, peopleTrapped: true, ...near(120) }, reporter.token);
  assert.equal(res.status, 201);
  assert.deepEqual(res.body.report.services.map((s) => s.name).sort(), ["Ambulance", "Fire and rescue", "Traffic police"]);
  serious = { key: res.body.key, reference: res.body.report.reference };
  [{ id: serious.id }] = (await pool.query("SELECT id FROM reports WHERE visitor_key = ?", [serious.key]))[0];

  // a signed-in reporter finds it in their account
  const mine = await api("GET", "/me/reports", { token: reporter.token });
  assert.deepEqual(mine.body.reports.map((r) => r.reference), [serious.reference]);
  assert.equal(mine.body.reports[0].visitorKey, serious.key);
});

test("a report needs a type, whether anyone is hurt, and a place; robots are refused", async () => {
  assert.match((await send({ latitude: undefined })).body.message, /Where it happened is missing/);
  assert.equal((await send({ latitude: 95 })).status, 400);
  assert.match((await send({ severity: undefined })).body.message, /anyone is hurt/);
  assert.equal((await send({ typeId: 999999 })).status, 400);
  assert.equal((await send({ phone: "12" })).status, 400);
  assert.equal((await send({ occurredAt: "2001-01-01T00:00:00Z" })).status, 400);
  assert.equal((await send({ website: "http://spam.test" })).status, 400);
});

test("a lost link comes back with the reference and the phone number", async () => {
  const found = await api("POST", "/public/reports/find", { body: { reference: `#${minor.reference.toLowerCase()}`, phone: "0788555444" } });
  assert.equal(found.status, 200);
  assert.equal(found.body.key, minor.key);
  // a signed-in reporter's phone is their account's
  assert.equal((await api("POST", "/public/reports/find", { body: { reference: serious.reference, phone: "+250788111222" } })).body.key, serious.key);
  const wrong = await api("POST", "/public/reports/find", { body: { reference: minor.reference, phone: "0788000000" } });
  assert.equal(wrong.status, 404);
  assert.equal((await api("GET", `/public/reports/${"x".repeat(32)}`)).status, 404);
});

test("each service sees the reports sent to it, and nobody else's", async () => {
  const policeList = await api("GET", "/admin/reports?status=active", { token: police.token });
  assert.deepEqual(policeList.body.reports.map((r) => r.reference).sort(), [minor.reference, serious.reference].sort());
  // worst first
  assert.equal(policeList.body.reports[0].reference, serious.reference);

  const medicList = await api("GET", "/admin/reports", { token: medic.token });
  assert.deepEqual(medicList.body.reports.map((r) => r.reference), [serious.reference]);
  assert.equal((await staffView(minor.id, medic)).status, 404);
  assert.equal((await api("GET", "/admin/reports", { token: reporter.token })).status, 403);

  const summary = await api("GET", "/admin/reports/summary", { token: police.token });
  assert.equal(summary.body.summary.open, 2);
  assert.equal(summary.body.summary.serious, 1);
  assert.equal(summary.body.summary.waitingForUs, 2);
});

test("a service moves its own part; the report follows: on the way, at the scene, cleared", async () => {
  // the ambulance cannot move the police's part
  assert.equal((await move(serious.id, "police", "acknowledged", medic)).status, 403);

  const seen = await move(serious.id, "police", "acknowledged", police);
  assert.equal(seen.status, 200);
  assert.equal(seen.body.report.status, "responding");
  // whoever moves a free one takes it
  assert.equal(seen.body.report.dispatches.find((d) => d.serviceId === ids.service.police).assignedTo, police.id);
  assert.equal((await move(serious.id, "police", "acknowledged", police)).status, 409);

  await move(serious.id, "medical", "en_route", medic);
  const there = await move(serious.id, "medical", "on_scene", medic, "Two patients, one unconscious");
  assert.equal(there.body.report.status, "on_scene");
  // a status change's comment is for staff
  assert.equal(there.body.updates.at(-1).internal, true);

  // staff only go forward; an admin may go back
  assert.equal((await move(serious.id, "medical", "en_route", medic)).status, 403);
  assert.equal((await move(serious.id, "medical", "en_route", admin)).status, 200);
  await move(serious.id, "medical", "on_scene", medic);

  const reporterView = await api("GET", `/public/reports/${serious.key}`);
  assert.equal(reporterView.body.report.statusLabel, "Help is at the scene");
  assert.ok(reporterView.body.report.steps.find((s) => s.key === "on_scene").at);
  assert.equal(JSON.stringify(reporterView.body).includes("unconscious"), false);
  assert.equal(JSON.stringify(reporterView.body).includes("Officer Tester"), false);

  for (const service of ["police", "medical", "fire"]) await move(serious.id, service, "completed", admin);
  const cleared = await staffView(serious.id, admin);
  assert.equal(cleared.body.report.status, "cleared");
  assert.ok(cleared.body.report.clearedAt);
  assert.ok(cleared.body.report.firstResponseAt);
});

test("declining needs a reason; a report no service holds goes to the admins' queue", async () => {
  assert.equal((await move(minor.id, "police", "declined", police)).status, 400);
  const declined = await move(minor.id, "police", "declined", police, "Outside our district");
  assert.equal(declined.status, 200);
  const view = await staffView(minor.id, admin);
  assert.equal(view.body.report.queue, "admins");
  // the police keep seeing it (they worked on it), but can no longer move it
  assert.equal((await staffView(minor.id, police)).status, 200);
  assert.equal((await move(minor.id, "police", "acknowledged", police)).status, 403);

  const queue = await api("GET", "/admin/reports?queue=admins", { token: admin.token });
  assert.deepEqual(queue.body.reports.map((r) => r.reference), [minor.reference]);
  // the reporter no longer sees a service that declined
  assert.deepEqual((await api("GET", `/public/reports/${minor.key}`)).body.report.services, []);

  // the control room sends it again: back to the services
  const resent = await api("POST", `/admin/reports/${minor.id}/dispatches`, { token: admin.token, body: { serviceId: ids.service.police, comment: "It is in your district, KN 3 Rd" } });
  assert.equal(resent.status, 201);
  assert.equal(resent.body.report.queue, "services");
  assert.equal(resent.body.report.dispatches[0].status, "notified");
});

test("a service calls in another; service staff escalate to the admins", async () => {
  const called = await api("POST", `/admin/reports/${minor.id}/dispatches`, { token: police.token, body: { serviceId: ids.service.medical, comment: "Driver feels dizzy" } });
  assert.equal(called.status, 201);
  assert.ok(called.body.report.dispatches.some((d) => d.serviceName === "Ambulance"));
  assert.equal((await api("POST", `/admin/reports/${minor.id}/dispatches`, { token: police.token, body: { serviceId: ids.service.medical } })).status, 409);
  // now the ambulance sees it
  assert.equal((await staffView(minor.id, medic)).status, 200);

  assert.equal((await api("POST", `/admin/reports/${minor.id}/escalate`, { token: police.token, body: {} })).status, 400);
  const escalated = await api("POST", `/admin/reports/${minor.id}/escalate`, { token: police.token, body: { comment: "A government vehicle is involved" } });
  assert.equal(escalated.status, 200);
  assert.equal(escalated.body.report.queue, "admins");
  assert.equal((await api("POST", `/admin/reports/${minor.id}/escalate`, { token: admin.token, body: { comment: "x x x" } })).status, 403);
  const done = await api("PUT", `/admin/reports/${minor.id}/review`, { token: admin.token, body: { action: "done", comment: "Spoke to the district commander" } });
  assert.equal(done.body.report.queue, "services");
});

test("within a service: staff take a free report or let go of their own; admins assign anyone in the service", async () => {
  const path = `/admin/reports/${minor.id}/dispatches/${ids.service.police}/assign`;
  assert.equal((await api("PUT", path, { token: police2.token, body: { userId: police2.id } })).status, 200);
  const taken = await api("PUT", path, { token: police.token, body: { userId: police.id } });
  assert.equal(taken.status, 403);
  assert.match(taken.body.message, /Sergeant Tester already has it/);
  assert.equal((await api("PUT", path, { token: admin.token, body: { userId: medic.id } })).status, 400);
  assert.equal((await api("PUT", path, { token: admin.token, body: { userId: police.id } })).status, 200);
  assert.equal((await api("PUT", path, { token: police.token, body: { userId: null } })).status, 200);
});

test("staff correct the details; notes stay internal unless sent as a reply", async () => {
  const edited = await api("PUT", `/admin/reports/${minor.id}/details`, { token: police.token, body: { severity: "moderate", injuredCount: 1, blockingRoad: true } });
  assert.equal(edited.status, 200);
  assert.equal(edited.body.report.severity, "moderate");
  assert.equal(edited.body.updates.at(-1).comment, "Changed severity, people hurt, road blocked");

  await api("POST", `/admin/reports/${minor.id}/updates`, { token: police.token, body: { comment: "Driver's licence checked" } });
  await api("POST", `/admin/reports/${minor.id}/updates`, { token: police.token, body: { comment: "Officers are on their way to you.", reply: true } });
  const view = await api("GET", `/public/reports/${minor.key}`);
  assert.deepEqual(view.body.messages.map((m) => m.comment), ["Officers are on their way to you."]);

  const fromReporter = await api("POST", `/public/reports/${minor.key}/messages`, { body: { comment: "The blue car is leaving!" } });
  assert.equal(fromReporter.status, 201);
  assert.equal(fromReporter.body.messages.at(-1).author, "You");
  const staffSide = await staffView(minor.id, police);
  assert.equal(staffSide.body.updates.at(-1).authorName, "Passer-by");
});

test("the control room confirms, rejects duplicates, reopens and closes", async () => {
  // a second report of the same crash, 80 m away
  const again = await send({ ...near(80), typeId: ids.type.Motorcycle, severity: "moderate" });
  const [{ id: dupId }] = (await pool.query("SELECT id FROM reports WHERE visitor_key = ?", [again.body.key]))[0];
  const view = await staffView(dupId, admin);
  assert.ok(view.body.nearby.some((n) => n.reference === serious.reference));

  assert.equal((await api("PUT", `/admin/reports/${dupId}/review`, { token: police.token, body: { action: "verify" } })).status, 403);
  const verified = await api("PUT", `/admin/reports/${dupId}/review`, { token: admin.token, body: { action: "verify" } });
  assert.equal(verified.body.report.status, "verified");
  assert.equal((await api("PUT", `/admin/reports/${dupId}/review`, { token: admin.token, body: { action: "verify" } })).status, 409);

  assert.equal((await api("PUT", `/admin/reports/${dupId}/review`, { token: admin.token, body: { action: "reject" } })).status, 400);
  const rejected = await api("PUT", `/admin/reports/${dupId}/review`, { token: admin.token, body: { action: "reject", duplicateOf: serious.reference } });
  assert.equal(rejected.status, 200);
  assert.equal(rejected.body.report.status, "rejected");
  assert.equal(rejected.body.report.duplicateOfReference, serious.reference);
  // every service still on it stood down
  assert.ok(rejected.body.report.dispatches.every((d) => d.status === "declined"));
  const told = await api("GET", `/public/reports/${again.body.key}`);
  assert.match(told.body.report.why, /already reported/);
  assert.equal((await api("POST", `/public/reports/${again.body.key}/messages`, { body: { comment: "Hello?" } })).status, 409);
  assert.equal((await move(dupId, "police", "acknowledged", police)).status, 409);

  const reopened = await api("PUT", `/admin/reports/${dupId}/review`, { token: admin.token, body: { action: "reopen", comment: "Different motorbike" } });
  assert.equal(reopened.body.report.status, "verified");
  assert.equal(reopened.body.report.queue, "admins");

  const closed = await api("PUT", `/admin/reports/${serious.id}/review`, { token: admin.token, body: { action: "close", comment: "Both patients at CHUK", reply: true } });
  assert.equal(closed.body.report.status, "closed");
  const closedView = await api("GET", `/public/reports/${serious.key}`);
  assert.equal(closedView.body.report.finished, true);
  assert.equal(closedView.body.messages.at(-1).comment, "Closed: Both patients at CHUK");
});

test("the control center's map: what is in progress, within each service's view", async () => {
  assert.equal((await api("GET", "/admin/reports/live", { token: reporter.token })).status, 403);
  const all = await api("GET", "/admin/reports/live", { token: admin.token });
  assert.equal(all.status, 200);
  // the closed one stays a while, so the map shows what just finished
  assert.ok(all.body.reports.some((r) => r.reference === serious.reference));
  assert.ok(all.body.reports.every((r) => typeof r.latitude === "number" && Array.isArray(r.dispatches)));
  const medicMap = await api("GET", "/admin/reports/live", { token: medic.token });
  assert.ok(medicMap.body.reports.every((r) => r.dispatches.some((d) => d.serviceId === ids.service.medical) || r.reportedBy === medic.id));
});

test("staff log an accident that was phoned in", async () => {
  const res = await api("POST", "/admin/reports", { token: admin.token, body: { typeId: ids.type["Vehicle on fire"], severity: "minor", onFire: true, ...near(2000), place: "Nyabugogo bus park" } });
  assert.equal(res.status, 201);
  assert.equal(res.body.report.source, "staff");
  assert.deepEqual(res.body.report.dispatches.map((d) => d.serviceName).sort(), ["Fire and rescue", "Traffic police"]);
  assert.equal((await api("POST", `/admin/reports/${res.body.report.id}/updates`, { token: admin.token, body: { comment: "Hello", reply: true } })).status, 400);
});

test("services: admins keep the list; a switched-off service gets no new reports", async () => {
  assert.equal((await api("POST", "/admin/services", { token: police.token, body: { name: "Tow trucks" } })).status, 403);
  const created = await api("POST", "/admin/services", { token: admin.token, body: { name: "Road works", kind: "roads", phone: "+250788000999" } });
  assert.equal(created.status, 201);
  assert.equal((await api("POST", "/admin/services", { token: admin.token, body: { name: "Road works" } })).status, 409);

  // a new type sent to road works and the police
  const type = await api("POST", "/admin/accident-types", {
    token: admin.token,
    body: { name: "Pothole or road damage", icon: "alert", serviceIds: [created.body.service.id, ids.service.police] },
  });
  assert.equal(type.status, 201);
  assert.deepEqual(type.body.type.services.map((s) => s.name), ["Road works", "Traffic police"]);
  const routed = await send({ typeId: type.body.type.id, ...near(5000) });
  assert.deepEqual(routed.body.report.services.map((s) => s.name).sort(), ["Road works", "Traffic police"]);

  // switched off: the next one goes to the police only; it cannot be deleted while working one
  await api("PUT", `/admin/services/${created.body.service.id}/deactivate`, { token: admin.token });
  const next = await send({ typeId: type.body.type.id, ...near(6000) });
  assert.deepEqual(next.body.report.services.map((s) => s.name), ["Traffic police"]);
  const blocked = await api("DELETE", `/admin/services/${created.body.service.id}`, { token: admin.token });
  assert.equal(blocked.status, 409);
  assert.match(blocked.body.message, /still working 1 report/);

  // a hidden type is not offered to reporters
  await api("PUT", `/admin/accident-types/${type.body.type.id}/deactivate`, { token: admin.token });
  assert.ok(!(await api("GET", "/public/types")).body.types.some((t) => t.name === "Pothole or road damage"));
  assert.equal((await send({ typeId: type.body.type.id })).status, 400);

  // staff read the lists, to call in a service
  assert.equal((await api("GET", "/admin/services", { token: police.token })).status, 200);
  assert.equal((await api("PUT", `/admin/accident-types/${type.body.type.id}/activate`, { token: police.token })).status, 403);
});

test("admins put staff in a service", async () => {
  const roles = await api("GET", "/admin/roles", { token: admin.token });
  const agentRole = roles.body.roles.find((r) => r.name === ROLE.AGENT);
  const created = await api("POST", "/admin/users", {
    token: admin.token,
    body: { email: "nurse@roadalert.test", password: PASSWORD, fullName: "Nadia Nurse", roleIds: [agentRole.id], serviceId: ids.service.medical },
  });
  assert.equal(created.status, 201);
  assert.equal(created.body.user.serviceName, "Ambulance");
  const listed = await api("GET", `/admin/users?serviceId=${ids.service.medical}`, { token: admin.token });
  assert.deepEqual(listed.body.users.map((u) => u.fullName).sort(), ["Medic Tester", "Nadia Nurse"]);
  assert.equal((await api("PUT", `/admin/users/${created.body.user.id}`, { token: admin.token, body: { serviceId: 999999 } })).status, 400);
  const moved = await api("PUT", `/admin/users/${created.body.user.id}`, { token: admin.token, body: { serviceId: ids.service.fire } });
  assert.equal(moved.body.user.serviceName, "Fire and rescue");
});

test("every report step is in the audit log", async () => {
  const log = await api("GET", "/admin/audit", { token: admin.token });
  const actions = new Set(log.body.entries.map((e) => e.action));
  for (const action of ["Updated a service's progress on a report", "Sent a report to a service", "Escalated a report to the admins", "Confirmed, closed, rejected or reopened a report", "Created a service"]) {
    assert.ok(actions.has(action), action);
  }
});

test("staff learn their own service with their account; the control room has none", async () => {
  const mine = await api("GET", "/auth/me", { token: medic.token });
  assert.equal(mine.status, 200);
  assert.equal(mine.body.user.serviceId, ids.service.medical);
  assert.equal(mine.body.user.serviceName, "Ambulance");
  const control = await api("GET", "/auth/me", { token: admin.token });
  assert.equal(control.body.user.serviceId, null);
});
