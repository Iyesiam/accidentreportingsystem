import { P } from "../config/permissions.js";
import { withTransaction } from "../db/pool.js";
import { findService } from "../db/services.js";
import {
  DISPATCH_FLOW,
  DISPATCH_STATUSES,
  FINISHED,
  QUEUES,
  REFERENCE_RE,
  REPORT_STATUSES,
  SEVERITIES,
  addUpdate,
  assignDispatch,
  findReport,
  listReports,
  liveReports,
  lockDispatches,
  lockReport,
  nearbyReports,
  reportSummary,
  reportUpdates,
  sendToService,
  setDispatchStatus,
  setQueue,
  setReview,
  staffCanSee,
  syncReport,
  updateDetails,
} from "../db/reports.js";
import { pool } from "../db/pool.js";
import { findUserById, listHoldersOf } from "../db/users.js";
import { isHiddenUser } from "../db/visibility.js";
import { HttpError } from "../utils/http.js";
import { oneOf, parseId, parsePaging, parseSearch, parseText } from "../utils/validate.js";
import { claimAttachments, parseAttachments, withAttachments } from "../services/attachments.js";
import { createReport } from "../services/newReport.js";
import { parseDetails, parseReportInput } from "../services/reportInput.js";

// The staff side of reports. Each service works the reports sent to it: its
// staff acknowledge a report, move their service's part along (on the way, at
// the scene, done) or decline it, add notes and photos, call in another
// service, and escalate to the admins. Admins (the control room) work every
// report: they route reports to services, verify them, reject false ones and
// duplicates, and close them once cleared. Every step is an update with a
// comment; staff notes are internal unless sent as a reply to the reporter.

const isAdmin = (user) => user.permissions.includes(P.MANAGE_REPORTS);
const isServiceStaff = (user) => user.permissions.includes(P.WORK_REPORTS);
/** One staff member's view of the reports: null for admins, who see everything. */
const viewOf = (user) => (isAdmin(user) ? null : { serviceId: user.serviceId, userId: user.id });

/** The report, if the caller may see it. */
async function loadReport(req) {
  const report = await findReport(parseId(req.params.id, "report id"));
  const visible = report && (isAdmin(req.user) || (isServiceStaff(req.user) && (await staffCanSee(report.id, { serviceId: req.user.serviceId, userId: req.user.id }))));
  if (!visible) throw new HttpError(404, "Report not found");
  return report;
}

/** May this person move this service's part of the report? Admins always; staff of that service. */
const canWorkDispatch = (user, dispatch) => isAdmin(user) || (isServiceStaff(user) && user.serviceId === dispatch.serviceId);
/** May this person change the report's details and call in services? Admins, and staff whose service holds it. */
const canWorkReport = (user, report) =>
  isAdmin(user) || (isServiceStaff(user) && report.dispatches.some((d) => d.serviceId === user.serviceId && d.status !== "declined"));

function abilities(user, report) {
  const finished = FINISHED.includes(report.status);
  return {
    canManage: isAdmin(user),
    canWork: !finished && canWorkReport(user, report),
    canEscalate: !finished && !isAdmin(user) && isServiceStaff(user) && report.queue === "services",
    /** the services whose part this person may move */
    dispatchesICanWork: finished ? [] : report.dispatches.filter((d) => canWorkDispatch(user, d)).map((d) => d.serviceId),
  };
}

async function respond(res, status, message, reportId, user) {
  const report = await findReport(reportId);
  res.status(status).json({
    message,
    ...(await withAttachments(report, await reportUpdates(reportId))),
    nearby: await nearbyReports(report.id, report),
    ...abilities(user, report),
  });
}

// GET /admin/reports?queue=&status=active|open|<status>&severity=&typeId=&serviceId=&search=&since=&sort=urgency|newest|oldest|updatedAt&page=&limit=
export async function getReports(req, res) {
  const { status } = req.query;
  if (status && status !== "active" && status !== "open" && !REPORT_STATUSES.includes(status)) throw new HttpError(400, "Invalid status");
  const since = req.query.since ? new Date(req.query.since) : undefined;
  if (since && Number.isNaN(since.getTime())) throw new HttpError(400, "Invalid since date");
  res.json(
    await listReports({
      view: viewOf(req.user),
      queue: oneOf(req.query.queue, QUEUES, "queue"),
      status,
      severity: oneOf(req.query.severity, SEVERITIES, "severity"),
      typeId: req.query.typeId ? parseId(req.query.typeId, "type id") : undefined,
      serviceId: req.query.serviceId ? parseId(req.query.serviceId, "service id") : undefined,
      search: parseSearch(req.query.search),
      since,
      sort: req.query.sort,
      ...parsePaging(req.query),
    }),
  );
}

// GET /admin/reports/summary — counts for the queue header and the menu badge
export async function getSummary(req, res) {
  res.json({ summary: await reportSummary({ view: viewOf(req.user), serviceId: req.user.serviceId }) });
}

// GET /admin/reports/live — the control center's map: reports in progress and the recently finished
export async function getLive(req, res) {
  res.json({ reports: await liveReports({ view: viewOf(req.user) }), at: new Date().toISOString() });
}

// GET /admin/reports/:id — with every update (internal ones included), its services and reports nearby
export async function getReport(req, res) {
  const report = await loadReport(req);
  res.json({ ...(await withAttachments(report, await reportUpdates(report.id))), nearby: await nearbyReports(report.id, report), ...abilities(req.user, report) });
}

// POST /admin/reports { …as a public report } — logging an accident someone phoned in
export async function createReportAsStaff(req, res) {
  const input = await parseReportInput(req.body);
  const files = await parseAttachments(req.body.attachments);
  const { report } = await createReport(input, { source: "staff", files });
  await withTransaction(async (db) => {
    await lockReport(db, report.id);
    await addUpdate(db, report.id, { authorId: req.user.id, comment: "Logged by staff from a phone call or a sighting", internal: true });
  });
  await respond(res, 201, report.dispatches.length ? `Sent to ${report.dispatches.map((d) => d.serviceName).join(", ")}` : "Logged in the admins' queue", report.id, req.user);
}

function assertOpen(report) {
  if (FINISHED.includes(report.status)) throw new HttpError(409, "This report is closed. Reopen it first.");
}

// POST /admin/reports/:id/updates { comment, reply?, attachments? } — a note among staff, or with reply: true, a message to the reporter
export async function addNote(req, res) {
  const files = await parseAttachments(req.body.attachments);
  const comment = parseText(req.body.comment, "A comment", { min: 2, max: 4000 });
  const report = await loadReport(req);
  const reply = req.body.reply === true;
  if (reply && report.source !== "public") throw new HttpError(400, "This report was logged by staff: there is no reporter to reply to");
  await withTransaction(async (db) => {
    await lockReport(db, report.id);
    const updateId = await addUpdate(db, report.id, { authorId: req.user.id, comment, internal: !reply });
    await claimAttachments(db, files, report.id, updateId);
  });
  await respond(res, 201, reply ? "Sent to the reporter" : "Note added", report.id, req.user);
}

const DISPATCH_WORDS = {
  acknowledged: "has seen it",
  en_route: "is on the way",
  on_scene: "is at the scene",
  completed: "has finished at the scene",
  declined: "declined it",
  notified: "was alerted again",
};

// PUT /admin/reports/:id/dispatches/:serviceId { status, comment? } — moves one service's part.
// Staff move their service's part forward (steps may be skipped) or decline it
// with a reason; admins may also move it back.
export async function moveDispatch(req, res) {
  const report = await loadReport(req);
  assertOpen(report);
  const serviceId = parseId(req.params.serviceId, "service id");
  const dispatch = report.dispatches.find((d) => d.serviceId === serviceId);
  if (!dispatch) throw new HttpError(404, "This report was not sent to that service");
  if (!canWorkDispatch(req.user, dispatch)) throw new HttpError(403, "Only that service's staff or an admin can update its progress");

  const status = oneOf(req.body.status, DISPATCH_STATUSES, "status");
  if (!status) throw new HttpError(400, "Choose the new status");
  if (status === dispatch.status) throw new HttpError(409, `${dispatch.serviceName} already ${DISPATCH_WORDS[status]}`);
  const comment = String(req.body.comment ?? "").trim();
  if (status === "declined" && comment.length < 3) throw new HttpError(400, "Say why the service is declining it, so the control room can send someone else");
  if (comment.length > 2000) throw new HttpError(400, "The comment must be at most 2000 characters");
  const backwards = DISPATCH_FLOW.indexOf(status) < DISPATCH_FLOW.indexOf(dispatch.status) && status !== "declined";
  if (!isAdmin(req.user) && (backwards || dispatch.status === "declined" || dispatch.status === "completed")) {
    throw new HttpError(403, "Only an admin can move a service's progress back");
  }

  await withTransaction(async (db) => {
    const current = await lockReport(db, report.id);
    const dispatches = await lockDispatches(db, report.id);
    const locked = dispatches.find((d) => d.serviceId === serviceId);
    await setDispatchStatus(db, locked, status, req.user.id);
    await addUpdate(db, report.id, {
      authorId: req.user.id,
      dispatchId: locked.id,
      fromStatus: dispatch.status,
      toStatus: status,
      comment: comment || `${dispatch.serviceName} ${DISPATCH_WORDS[status]}`,
      internal: true,
    });
    await syncReport(db, current, dispatches);
  });
  await respond(res, 200, `${dispatch.serviceName} ${DISPATCH_WORDS[status]}`, report.id, req.user);
}

// POST /admin/reports/:id/dispatches { serviceId, comment? } — sends the report to another service
// (admins routing it, or a service calling in another: police asking for an ambulance)
export async function addDispatch(req, res) {
  const report = await loadReport(req);
  assertOpen(report);
  if (!canWorkReport(req.user, report)) throw new HttpError(403, "Only the control room or a service working this report can call in another");
  const service = await findService(parseId(req.body.serviceId, "service id"));
  if (!service || !service.isActive) throw new HttpError(400, "That service does not exist or is switched off");
  const comment = String(req.body.comment ?? "").trim().slice(0, 2000);

  let sent = false;
  await withTransaction(async (db) => {
    const current = await lockReport(db, report.id);
    const dispatchId = await sendToService(db, report.id, service.id, req.user.id);
    if (!dispatchId) return;
    sent = true;
    await addUpdate(db, report.id, { authorId: req.user.id, dispatchId, toStatus: "notified", comment: comment || `Sent to ${service.name}`, internal: true });
    // the control room has routed it: back to the services
    if (current.queue === "admins" && isAdmin(req.user)) {
      await setQueue(db, report.id, "services");
      current.queue = "services";
    }
    await syncReport(db, current, await lockDispatches(db, report.id));
  });
  if (!sent) throw new HttpError(409, `${service.name} already has this report`);
  await respond(res, 201, `Sent to ${service.name}`, report.id, req.user);
}

/** The staff member must be active and belong to that service (admins may hold any). */
async function assertCanHold(userId, serviceId) {
  if (await isHiddenUser(userId)) throw new HttpError(400, "That person cannot be given reports");
  const user = await findUserById(userId);
  if (!user || user.status !== "active") throw new HttpError(400, "That person is not an active account");
  const holders = await listHoldersOf([P.WORK_REPORTS, P.MANAGE_REPORTS]);
  const holder = holders.find((h) => h.id === userId);
  if (!holder) throw new HttpError(400, "That person does not work reports");
  const admins = await listHoldersOf([P.MANAGE_REPORTS]);
  if (!admins.some((a) => a.id === userId) && holder.serviceId !== serviceId) throw new HttpError(400, `${user.fullName} is not in this service`);
  return user;
}

// PUT /admin/reports/:id/dispatches/:serviceId/assign { userId } — who in the service handles it (null lets go).
// Staff take a free one for themselves or let go of their own; admins assign anyone.
export async function assign(req, res) {
  const report = await loadReport(req);
  assertOpen(report);
  const serviceId = parseId(req.params.serviceId, "service id");
  const dispatch = report.dispatches.find((d) => d.serviceId === serviceId);
  if (!dispatch) throw new HttpError(404, "This report was not sent to that service");
  if (!canWorkDispatch(req.user, dispatch)) throw new HttpError(403, "Only that service's staff or an admin can assign it");
  const userId = req.body.userId === null || req.body.userId === undefined || req.body.userId === "" ? null : parseId(req.body.userId, "user id");

  if (!isAdmin(req.user)) {
    const taking = userId === req.user.id && (dispatch.assignedTo === null || dispatch.assignedTo === req.user.id);
    const lettingGo = userId === null && dispatch.assignedTo === req.user.id;
    if (!taking && !lettingGo) {
      throw new HttpError(403, dispatch.assignedTo ? `${dispatch.assignedToName} already has it. Ask an admin to reassign it.` : "Staff can take a free report for themselves or let go of their own");
    }
  }
  if (userId === dispatch.assignedTo) return respond(res, 200, "No change", report.id, req.user);
  const assignee = userId ? await assertCanHold(userId, serviceId) : null;
  const note = assignee
    ? assignee.id === req.user.id
      ? `Took it for ${dispatch.serviceName}`
      : `${dispatch.serviceName}: given to ${assignee.fullName}`
    : `${dispatch.serviceName}: nobody holds it now`;

  await withTransaction(async (db) => {
    await lockReport(db, report.id);
    await assignDispatch(db, dispatch.id, assignee?.id ?? null);
    await addUpdate(db, report.id, { authorId: req.user.id, dispatchId: dispatch.id, comment: note, internal: true });
  });
  await respond(res, 200, note, report.id, req.user);
}

// POST /admin/reports/:id/escalate { comment } — service staff hand it to the admins' queue
export async function escalate(req, res) {
  const report = await loadReport(req);
  assertOpen(report);
  if (isAdmin(req.user) || !isServiceStaff(req.user)) throw new HttpError(403, "Only service staff escalate to the admins");
  if (report.queue === "admins") throw new HttpError(409, "This report is already with the admins");
  const comment = parseText(req.body.comment, "Why it needs the admins", { min: 3, max: 2000 });
  await withTransaction(async (db) => {
    await lockReport(db, report.id);
    await setQueue(db, report.id, "admins");
    await addUpdate(db, report.id, { authorId: req.user.id, comment: `Escalated to the admins: ${comment}`, internal: true });
  });
  await respond(res, 200, "Escalated to the admins", report.id, req.user);
}

// PUT /admin/reports/:id/review { action: verify|close|reject|reopen|done, comment?, duplicateOf?, reply? }
// The control room's decisions. Rejecting (false, or a duplicate of another
// report by its reference) stands down every service still on it; "done"
// takes a report out of the admins' queue without changing anything else.
export async function review(req, res) {
  const report = await loadReport(req);
  const action = oneOf(req.body.action, ["verify", "close", "reject", "reopen", "done"], "action");
  if (!action) throw new HttpError(400, "Choose what to do");
  const comment = String(req.body.comment ?? "").trim().slice(0, 2000);
  const finished = FINISHED.includes(report.status);

  let duplicate = null;
  if (action === "reject") {
    if (finished) throw new HttpError(409, "This report is already closed");
    if (req.body.duplicateOf) {
      const reference = String(req.body.duplicateOf).trim().toUpperCase().replace(/^#/, "");
      if (!REFERENCE_RE.test(reference)) throw new HttpError(400, "Give the other report's reference, like RA7K3M9Q");
      const [[row]] = await pool.execute("SELECT id FROM reports WHERE reference = ? AND id <> ?", [reference, report.id]);
      if (!row) throw new HttpError(400, "No other report has that reference");
      duplicate = row.id;
    } else if (comment.length < 3) throw new HttpError(400, "Say why it is being rejected");
  }
  if (action === "verify" && (finished || report.verifiedAt)) throw new HttpError(409, finished ? "This report is closed" : "This report is already confirmed");
  if (action === "close" && finished) throw new HttpError(409, "This report is already closed");
  if (action === "reopen" && !finished) throw new HttpError(409, "This report is not closed");
  if (action === "done" && report.queue !== "admins") throw new HttpError(409, "This report is not in the admins' queue");

  const messages = {
    verify: "Confirmed",
    close: "Closed",
    reject: duplicate ? "Rejected as a duplicate" : "Rejected",
    reopen: "Reopened",
    done: "Handed back to the services",
  };
  await withTransaction(async (db) => {
    const current = await lockReport(db, report.id);
    const dispatches = await lockDispatches(db, report.id);
    const from = current.status;
    if (action === "verify") {
      await setReview(db, report.id, { status: current.status === "received" ? "verified" : current.status, verified: true });
    } else if (action === "close" || action === "reject") {
      await setReview(db, report.id, { status: action === "close" ? "closed" : "rejected", duplicateOf: duplicate });
      // every service still on it stands down
      for (const d of dispatches.filter((d) => d.status !== "completed" && d.status !== "declined")) {
        await setDispatchStatus(db, d, action === "close" ? "completed" : "declined", req.user.id);
      }
    } else if (action === "reopen") {
      await setReview(db, report.id, { status: "received" });
      current.status = "received";
      await syncReport(db, current, dispatches);
    } else if (action === "done") {
      await setQueue(db, report.id, "services");
    }
    const [[after]] = await db.execute("SELECT status FROM reports WHERE id = ?", [report.id]);
    await addUpdate(db, report.id, {
      authorId: req.user.id,
      fromStatus: from,
      toStatus: after.status,
      comment: comment ? `${messages[action]}: ${comment}` : messages[action],
      // a reply tells the reporter too (never the reason for a rejection by default)
      internal: !(req.body.reply === true && report.source === "public"),
    });
  });
  await respond(res, 200, messages[action], report.id, req.user);
}

// PUT /admin/reports/:id/details { typeId?, severity?, injuredCount?, vehiclesCount?, peopleTrapped?, onFire?, blockingRoad?, place?, latitude?, longitude? }
export async function editDetails(req, res) {
  const report = await loadReport(req);
  assertOpen(report);
  if (!canWorkReport(req.user, report)) throw new HttpError(403, "You cannot change this report");
  const fields = await parseDetails(req.body);
  const labels = { typeId: "type", severity: "severity", injuredCount: "people hurt", vehiclesCount: "vehicles", peopleTrapped: "people trapped", onFire: "fire", blockingRoad: "road blocked", place: "place", latitude: "location", longitude: null };
  const keyOf = { typeId: "typeId", severity: "severity", injuredCount: "injuredCount", vehiclesCount: "vehiclesCount", peopleTrapped: "peopleTrapped", onFire: "onFire", blockingRoad: "blockingRoad", place: "place", latitude: "latitude", longitude: "longitude" };
  const changed = Object.keys(fields).filter((k) => fields[k] !== report[keyOf[k]]);
  if (changed.length === 0) return respond(res, 200, "No change", report.id, req.user);
  const note = `Changed ${[...new Set(changed.map((k) => labels[k]).filter(Boolean))].join(", ")}`;
  await withTransaction(async (db) => {
    await lockReport(db, report.id);
    await updateDetails(db, report.id, Object.fromEntries(changed.map((k) => [k, fields[k]])));
    await addUpdate(db, report.id, { authorId: req.user.id, comment: note, internal: true });
  });
  await respond(res, 200, "Report updated", report.id, req.user);
}

// GET /admin/reports/assignees?serviceId= — who a service's part can be given to
export async function getAssignees(req, res) {
  const serviceId = req.query.serviceId ? parseId(req.query.serviceId, "service id") : null;
  const [admins, everyone] = await Promise.all([listHoldersOf([P.MANAGE_REPORTS]), listHoldersOf([P.WORK_REPORTS, P.MANAGE_REPORTS])]);
  const adminIds = new Set(admins.map((a) => a.id));
  res.json({
    assignees: everyone
      .filter((u) => adminIds.has(u.id) || !serviceId || u.serviceId === serviceId)
      .map((u) => ({ ...u, admin: adminIds.has(u.id) })),
  });
}

