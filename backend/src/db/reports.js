import crypto from "node:crypto";
import { pool, pagedQuery } from "./pool.js";

export const SEVERITIES = ["minor", "moderate", "severe", "fatal"];
export const REPORT_STATUSES = ["received", "verified", "responding", "on_scene", "cleared", "closed", "rejected"];
/** Statuses that mean the report is over. */
export const FINISHED = ["closed", "rejected"];
export const QUEUES = ["services", "admins"];
export const DISPATCH_STATUSES = ["notified", "acknowledged", "en_route", "on_scene", "completed", "declined"];
/** The order a service moves through; "declined" can happen from any open step. */
export const DISPATCH_FLOW = ["notified", "acknowledged", "en_route", "on_scene", "completed"];

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function newReference() {
  return "RA" + [...crypto.randomBytes(6)].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}
export const REFERENCE_RE = /^RA[A-Z2-9]{6}$/;

/** A new private link secret: 24 random bytes, 32 characters. */
export const newVisitorKey = () => crypto.randomBytes(24).toString("base64url");

const REPORT_SELECT = `
  SELECT r.id, r.reference, r.type_id AS typeId, t.name AS typeName, t.icon AS typeIcon,
         r.description, r.severity, r.injured_count AS injuredCount, r.vehicles_count AS vehiclesCount,
         r.people_trapped AS peopleTrapped, r.on_fire AS onFire, r.blocking_road AS blockingRoad,
         r.latitude, r.longitude, r.accuracy_m AS accuracy, r.place, r.occurred_at AS occurredAt,
         r.status, r.queue, r.source, r.duplicate_of AS duplicateOf, dup.reference AS duplicateOfReference,
         r.reported_by AS reportedBy, (r.reported_by IS NULL) AS guest,
         COALESCE(rb.full_name, r.contact_name) AS reporterName, COALESCE(rb.phone, r.contact_phone) AS reporterPhone,
         rb.email AS reporterEmail,
         r.last_update_by AS lastUpdateBy, lu.full_name AS lastUpdateByName,
         r.verified_at AS verifiedAt, r.escalated_at AS escalatedAt, r.first_response_at AS firstResponseAt,
         r.cleared_at AS clearedAt, r.closed_at AS closedAt, r.created_at AS createdAt, r.updated_at AS updatedAt`;

const REPORT_FROM = `
  FROM reports r
  LEFT JOIN accident_types t ON t.id = r.type_id
  LEFT JOIN users rb ON rb.id = r.reported_by
  LEFT JOIN users lu ON lu.id = r.last_update_by
  LEFT JOIN reports dup ON dup.id = r.duplicate_of`;

const toReport = (row) =>
  row
    ? {
        ...row,
        guest: !!row.guest,
        peopleTrapped: !!row.peopleTrapped,
        onFire: !!row.onFire,
        blockingRoad: !!row.blockingRoad,
        latitude: Number(row.latitude),
        longitude: Number(row.longitude),
      }
    : null;

// Worst first, then the ones waiting longest; finished reports last
const URGENCY = "FIELD(r.status, 'closed', 'rejected'), FIELD(r.severity, 'fatal', 'severe', 'moderate', 'minor'), r.created_at ASC";
const SORT = {
  urgency: URGENCY,
  newest: "r.created_at DESC",
  oldest: "r.created_at ASC",
  updatedAt: "r.updated_at DESC",
};

// What a service's staff member sees: reports sent to their service, and any
// they sent or worked on themselves (so one they escalated stays in view)
const SERVICE_VIEW = `(EXISTS (SELECT 1 FROM report_dispatches d WHERE d.report_id = r.id AND d.service_id = ?)
  OR r.reported_by = ? OR EXISTS (SELECT 1 FROM report_updates ru WHERE ru.report_id = r.id AND ru.author_id = ?))`;

/** Whether this service staff member may see the report. */
export async function staffCanSee(reportId, { serviceId, userId }) {
  const [rows] = await pool.execute(`SELECT 1 FROM reports r WHERE r.id = ? AND ${SERVICE_VIEW}`, [reportId, serviceId ?? 0, userId, userId]);
  return rows.length > 0;
}

function filters({ view, reportedBy, queue, status, severity, typeId, serviceId, search, since }) {
  const where = [];
  const params = [];
  const add = (sql, ...values) => {
    where.push(sql);
    params.push(...values);
  };
  if (view) add(SERVICE_VIEW, view.serviceId ?? 0, view.userId, view.userId);
  if (reportedBy) add("r.reported_by = ?", reportedBy);
  if (queue) add("r.queue = ?", queue);
  if (status === "active") where.push("r.status NOT IN ('closed', 'rejected')");
  else if (status === "open") where.push("r.status NOT IN ('cleared', 'closed', 'rejected')");
  else if (status) add("r.status = ?", status);
  if (severity) add("r.severity = ?", severity);
  if (typeId) add("r.type_id = ?", typeId);
  if (serviceId) add("EXISTS (SELECT 1 FROM report_dispatches d WHERE d.report_id = r.id AND d.service_id = ?)", serviceId);
  if (since) add("r.created_at >= ?", since);
  if (search) {
    const like = `%${search}%`;
    add("(r.reference LIKE ? OR r.place LIKE ? OR r.description LIKE ? OR COALESCE(rb.full_name, r.contact_name) LIKE ? OR COALESCE(rb.phone, r.contact_phone) LIKE ?)", like, like, like, like, like);
  }
  return { where, params };
}

/** Adds dispatches: [{ serviceId, serviceName, kind, status, assignedTo… }] to each report, in one query. */
export async function withDispatches(reports) {
  if (reports.length === 0) return reports;
  const [rows] = await pool.query(
    `SELECT d.id, d.report_id AS reportId, d.service_id AS serviceId, s.name AS serviceName, s.kind AS serviceKind, s.phone AS servicePhone,
            d.status, d.assigned_to AS assignedTo, u.full_name AS assignedToName,
            d.acknowledged_at AS acknowledgedAt, d.arrived_at AS arrivedAt, d.completed_at AS completedAt, d.created_at AS createdAt, d.updated_at AS updatedAt
     FROM report_dispatches d INNER JOIN services s ON s.id = d.service_id LEFT JOIN users u ON u.id = d.assigned_to
     WHERE d.report_id IN (?) ORDER BY d.id`,
    [reports.map((r) => r.id)],
  );
  const byReport = new Map(reports.map((r) => [r.id, []]));
  for (const { reportId, ...d } of rows) byReport.get(reportId).push(d);
  return reports.map((r) => ({ ...r, dispatches: byReport.get(r.id) }));
}

/** `view` = { serviceId, userId }: one service staff member's view (see SERVICE_VIEW). */
export async function listReports({ sort = "urgency", page = 1, limit = 20, ...criteria }) {
  const { where, params } = filters(criteria);
  const result = await pagedQuery({
    select: REPORT_SELECT,
    from: REPORT_FROM,
    where,
    params,
    orderSql: `${SORT[sort] ?? SORT.urgency}, r.id DESC`,
    page,
    limit,
  });
  return { reports: await withDispatches(result.rows.map(toReport)), total: result.total, page, limit, pages: result.pages };
}

/**
 * What the control center's map shows: every report still in progress, and
 * those cleared, closed or rejected in the last `recentHours` (they fade out).
 */
export async function liveReports({ view, recentHours = 6, limit = 500 }) {
  const { where, params } = filters({ view });
  where.push("(r.status NOT IN ('cleared', 'closed', 'rejected') OR r.updated_at >= UTC_TIMESTAMP() - INTERVAL ? HOUR)");
  params.push(recentHours);
  const [rows] = await pool.query(`${REPORT_SELECT} ${REPORT_FROM} WHERE ${where.join(" AND ")} ORDER BY ${URGENCY}, r.id DESC LIMIT ?`, [...params, limit]);
  return withDispatches(rows.map(toReport));
}

export async function findReport(id, db = pool) {
  const [rows] = await db.execute(`${REPORT_SELECT} ${REPORT_FROM} WHERE r.id = ?`, [id]);
  const report = toReport(rows[0]);
  return report ? (await withDispatches([report]))[0] : null;
}

/** A report's updates, oldest first. `publicOnly`: what the reporter may see. */
export async function reportUpdates(reportId, { publicOnly = false } = {}) {
  const [rows] = await pool.execute(
    `SELECT ru.id, ru.dispatch_id AS dispatchId, s.name AS serviceName, ru.from_status AS fromStatus, ru.to_status AS toStatus,
            ru.comment, ru.internal, ru.created_at AS createdAt, ru.author_id AS authorId,
            COALESCE(u.full_name, r.contact_name) AS authorName, us.name AS authorServiceName
     FROM report_updates ru
     INNER JOIN reports r ON r.id = ru.report_id
     LEFT JOIN report_dispatches d ON d.id = ru.dispatch_id
     LEFT JOIN services s ON s.id = d.service_id
     LEFT JOIN users u ON u.id = ru.author_id
     LEFT JOIN services us ON us.id = u.service_id
     WHERE ru.report_id = ? ${publicOnly ? "AND ru.internal = 0" : ""} ORDER BY ru.id`,
    [reportId],
  );
  return rows.map((r) => ({ ...r, internal: !!r.internal }));
}

/** Inserts a report; returns its id. Call inside a transaction. */
export async function insertReport(db, report) {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const [result] = await db.execute(
        `INSERT INTO reports (reference, type_id, description, severity, injured_count, vehicles_count, people_trapped, on_fire, blocking_road,
                              latitude, longitude, accuracy_m, place, occurred_at, queue, source, reported_by, contact_name, contact_phone, visitor_key, last_update_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          newReference(),
          report.typeId,
          report.description,
          report.severity,
          report.injuredCount,
          report.vehiclesCount,
          report.peopleTrapped ? 1 : 0,
          report.onFire ? 1 : 0,
          report.blockingRoad ? 1 : 0,
          report.latitude,
          report.longitude,
          report.accuracy,
          report.place,
          report.occurredAt,
          report.queue,
          report.source,
          report.reportedBy,
          report.contactName,
          report.contactPhone,
          report.visitorKey,
          report.reportedBy,
        ],
      );
      return result.insertId;
    } catch (err) {
      if (err.code !== "ER_DUP_ENTRY" || attempt === 4) throw err;
    }
  }
  return null;
}

/** Locks the report row for the rest of the transaction and returns its current state. */
export async function lockReport(db, reportId) {
  const [[row]] = await db.execute(
    "SELECT id, status, queue, severity, reported_by AS reportedBy, verified_at AS verifiedAt FROM reports WHERE id = ? FOR UPDATE",
    [reportId],
  );
  return row;
}

/** The report's dispatches, locked. Call inside a transaction, after lockReport. */
export async function lockDispatches(db, reportId) {
  const [rows] = await db.execute(
    "SELECT id, service_id AS serviceId, status, assigned_to AS assignedTo FROM report_dispatches WHERE report_id = ? FOR UPDATE",
    [reportId],
  );
  return rows;
}

/**
 * Sends the report to a service. A service that declined it earlier gets it
 * again (back to "notified"). Returns the dispatch id, or null when the
 * service already has it open.
 */
export async function sendToService(db, reportId, serviceId, sentBy = null) {
  const [[existing]] = await db.execute("SELECT id, status FROM report_dispatches WHERE report_id = ? AND service_id = ? FOR UPDATE", [reportId, serviceId]);
  if (existing && existing.status !== "declined") return null;
  if (existing) {
    await db.execute(
      "UPDATE report_dispatches SET status = 'notified', assigned_to = NULL, sent_by = ?, acknowledged_at = NULL, arrived_at = NULL, completed_at = NULL WHERE id = ?",
      [sentBy, existing.id],
    );
    return existing.id;
  }
  const [result] = await db.execute("INSERT INTO report_dispatches (report_id, service_id, sent_by) VALUES (?, ?, ?)", [reportId, serviceId, sentBy]);
  return result.insertId;
}

/** Moves one service's dispatch; whoever moves an unassigned one takes it. */
export async function setDispatchStatus(db, dispatch, status, userId) {
  await db.execute(
    `UPDATE report_dispatches SET status = ?,
            assigned_to = CASE WHEN ? = 'declined' THEN assigned_to ELSE COALESCE(assigned_to, ?) END,
            acknowledged_at = CASE WHEN ? IN ('acknowledged', 'en_route', 'on_scene', 'completed') THEN COALESCE(acknowledged_at, UTC_TIMESTAMP()) ELSE acknowledged_at END,
            arrived_at = CASE WHEN ? IN ('on_scene', 'completed') THEN COALESCE(arrived_at, UTC_TIMESTAMP()) ELSE arrived_at END,
            completed_at = CASE WHEN ? = 'completed' THEN UTC_TIMESTAMP() ELSE NULL END
     WHERE id = ?`,
    [status, status, userId, status, status, status, dispatch.id],
  );
  dispatch.status = status;
}

export async function assignDispatch(db, dispatchId, userId) {
  await db.execute("UPDATE report_dispatches SET assigned_to = ? WHERE id = ?", [userId, dispatchId]);
}

/** Records a step on the report. Call inside a transaction. */
export async function addUpdate(db, reportId, { authorId = null, dispatchId = null, fromStatus = null, toStatus = null, comment, internal = false }) {
  const [result] = await db.execute(
    "INSERT INTO report_updates (report_id, dispatch_id, author_id, from_status, to_status, comment, internal) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [reportId, dispatchId, authorId, fromStatus, toStatus, comment, internal ? 1 : 0],
  );
  await db.execute("UPDATE reports SET last_update_by = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?", [authorId, reportId]);
  return result.insertId;
}

/** The report's status as its services' progress says (closed and rejected reports keep theirs). */
export function statusFromDispatches(current, dispatches) {
  if (FINISHED.includes(current.status)) return current.status;
  const open = dispatches.filter((d) => d.status !== "declined");
  if (open.length && open.every((d) => d.status === "completed")) return "cleared";
  if (open.some((d) => d.status === "on_scene")) return "on_scene";
  if (open.some((d) => d.status === "en_route" || d.status === "acknowledged")) return "responding";
  return current.verifiedAt ? "verified" : "received";
}

/**
 * Brings the report's status and queue in line with its dispatches: a report
 * no service holds any more goes to the admins' queue. Call inside a
 * transaction with the report and its dispatches locked. Returns the status.
 */
export async function syncReport(db, current, dispatches) {
  const status = statusFromDispatches(current, dispatches);
  const anyOpen = dispatches.some((d) => d.status !== "declined");
  const queue = !anyOpen && !FINISHED.includes(status) ? "admins" : current.queue;
  await db.execute(
    `UPDATE reports SET status = ?, queue = ?,
            first_response_at = CASE WHEN ? THEN COALESCE(first_response_at, UTC_TIMESTAMP()) ELSE first_response_at END,
            cleared_at = CASE WHEN ? = 'cleared' THEN COALESCE(cleared_at, UTC_TIMESTAMP()) WHEN ? IN ('closed', 'rejected') THEN cleared_at ELSE NULL END
     WHERE id = ?`,
    [status, queue, dispatches.some((d) => d.status !== "notified" && d.status !== "declined") ? 1 : 0, status, status, current.id],
  );
  current.status = status;
  current.queue = queue;
  return status;
}

/** An admin's decision on the whole report: verified, closed, rejected (as false or a duplicate) or reopened. */
export async function setReview(db, reportId, { status, verified = false, duplicateOf = null }) {
  await db.execute(
    `UPDATE reports SET status = ?, duplicate_of = ?,
            verified_at = CASE WHEN ? THEN COALESCE(verified_at, UTC_TIMESTAMP()) ELSE verified_at END,
            closed_at = CASE WHEN ? IN ('closed', 'rejected') THEN UTC_TIMESTAMP() ELSE NULL END,
            queue = CASE WHEN ? IN ('closed', 'rejected') THEN 'services' ELSE queue END
     WHERE id = ?`,
    [status, duplicateOf, verified ? 1 : 0, status, status, reportId],
  );
}

export async function setQueue(db, reportId, queue) {
  await db.execute(`UPDATE reports SET queue = ?, escalated_at = CASE WHEN ? = 'admins' THEN UTC_TIMESTAMP() ELSE escalated_at END WHERE id = ?`, [queue, queue, reportId]);
}

const DETAIL_COLUMNS = {
  typeId: "type_id",
  severity: "severity",
  injuredCount: "injured_count",
  vehiclesCount: "vehicles_count",
  peopleTrapped: "people_trapped",
  onFire: "on_fire",
  blockingRoad: "blocking_road",
  place: "place",
  latitude: "latitude",
  longitude: "longitude",
};

export async function updateDetails(db, reportId, fields) {
  const entries = Object.entries(fields).filter(([key]) => DETAIL_COLUMNS[key]);
  if (entries.length === 0) return;
  await db.execute(`UPDATE reports SET ${entries.map(([key]) => `${DETAIL_COLUMNS[key]} = ?`).join(", ")} WHERE id = ?`, [
    ...entries.map(([, value]) => (typeof value === "boolean" ? (value ? 1 : 0) : value)),
    reportId,
  ]);
}

/** Counts for the queue header and the menu badge, within one staff member's view when `view` is given. */
export async function reportSummary({ view = null, serviceId = null } = {}) {
  const { where, params } = filters({ view });
  const service = serviceId ?? view?.serviceId ?? null;
  const [[row]] = await pool.query(
    `SELECT COALESCE(SUM(r.status NOT IN ('cleared', 'closed', 'rejected')), 0) AS open,
            COALESCE(SUM(r.status = 'received'), 0) AS received,
            COALESCE(SUM(r.status IN ('responding', 'on_scene')), 0) AS responding,
            COALESCE(SUM(r.status NOT IN ('cleared', 'closed', 'rejected') AND r.severity IN ('severe', 'fatal')), 0) AS serious,
            COALESCE(SUM(r.queue = 'admins' AND r.status NOT IN ('closed', 'rejected')), 0) AS adminQueue,
            COALESCE(SUM(r.created_at >= UTC_DATE()), 0) AS today,
            COALESCE(SUM(r.status = 'cleared'), 0) AS awaitingClose,
            COALESCE(SUM(EXISTS (SELECT 1 FROM report_dispatches d WHERE d.report_id = r.id AND d.service_id = ? AND d.status = 'notified')), 0) AS waitingForUs
     FROM reports r LEFT JOIN users rb ON rb.id = r.reported_by ${where.length ? `WHERE ${where.join(" AND ")}` : ""}`,
    [service ?? 0, ...params],
  );
  return Object.fromEntries(Object.entries(row).map(([k, v]) => [k, Number(v)]));
}

/** The reports a signed-in reporter sent, newest first. */
export async function reportsOf(userId) {
  const [rows] = await pool.execute(
    `SELECT r.id, r.reference, r.visitor_key AS visitorKey, r.status, r.severity, r.place, t.name AS typeName, t.icon AS typeIcon,
            r.created_at AS createdAt, r.updated_at AS updatedAt
     FROM reports r LEFT JOIN accident_types t ON t.id = r.type_id
     WHERE r.reported_by = ? AND r.source = 'public' ORDER BY r.created_at DESC, r.id DESC LIMIT 200`,
    [userId],
  );
  return rows;
}

/** For each of these users: how many reports they sent and how many are still open. */
export async function reportCountsFor(userIds) {
  if (userIds.length === 0) return new Map();
  const [rows] = await pool.query(
    `SELECT reported_by AS userId, COUNT(*) AS total, SUM(status NOT IN ('cleared', 'closed', 'rejected')) AS open
     FROM reports WHERE reported_by IN (?) GROUP BY reported_by`,
    [userIds],
  );
  return new Map(rows.map((r) => [r.userId, { total: Number(r.total), open: Number(r.open) }]));
}

const looksLikeKey = (key) => typeof key === "string" && /^[\w-]{32}$/.test(key);

/** The report behind a private link, or null. */
export async function findReportByKey(key) {
  if (!looksLikeKey(key)) return null;
  const [rows] = await pool.execute("SELECT id FROM reports WHERE visitor_key = ? LIMIT 1", [key]);
  return rows[0] ? findReport(rows[0].id) : null;
}

/** A report's link secret from its reference and the phone number it was sent with, or null. */
export async function findKeyByPhone(reference, phone) {
  const [rows] = await pool.execute(
    `SELECT r.visitor_key AS visitorKey FROM reports r LEFT JOIN users u ON u.id = r.reported_by
     WHERE r.reference = ? AND COALESCE(u.phone, r.contact_phone) = ? LIMIT 1`,
    [reference, phone],
  );
  return rows[0]?.visitorKey ?? null;
}

/** Reports near a point in the last hours, for spotting duplicates (about `metres` around). */
export async function nearbyReports(reportId, { latitude, longitude, metres = 300, hours = 6 }) {
  const dLat = metres / 111_320;
  const dLng = metres / (111_320 * Math.max(Math.cos((latitude * Math.PI) / 180), 0.01));
  const [rows] = await pool.query(
    `SELECT r.id, r.reference, r.status, r.severity, r.place, r.created_at AS createdAt, t.name AS typeName
     FROM reports r LEFT JOIN accident_types t ON t.id = r.type_id
     WHERE r.id <> ? AND r.status <> 'rejected' AND r.latitude BETWEEN ? AND ? AND r.longitude BETWEEN ? AND ?
       AND r.created_at >= (SELECT created_at FROM reports WHERE id = ?) - INTERVAL ? HOUR
       AND r.created_at <= (SELECT created_at FROM reports WHERE id = ?) + INTERVAL ? HOUR
     ORDER BY r.created_at DESC LIMIT 10`,
    [reportId, latitude - dLat, latitude + dLat, longitude - dLng, longitude + dLng, reportId, hours, reportId, hours],
  );
  return rows;
}
