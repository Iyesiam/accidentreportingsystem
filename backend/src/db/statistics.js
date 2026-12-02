import { env } from "../config/env.js";
import { pool } from "./pool.js";

// The statistics module: accidents over a chosen period, with filters. "In
// the period" means reported in it. Days and hours are local time
// (LOCAL_UTC_OFFSET, Rwanda by default): the database keeps UTC.

const n = (v) => Number(v ?? 0);
const minutes = (v) => (v === null || v === undefined ? null : Math.round(Number(v)));
const OFFSET = () => env.localOffsetMinutes;
/** A UTC column read as local time, for grouping by day and hour. */
const local = (column) => `(${column} + INTERVAL ${OFFSET()} MINUTE)`;

/** The UTC moments a local "YYYY-MM-DD"–"YYYY-MM-DD" period starts and ends. */
function bounds(from, to) {
  const start = new Date(Date.parse(`${from}T00:00:00Z`) - OFFSET() * 60_000);
  const end = new Date(Date.parse(`${to}T00:00:00Z`) + 86400_000 - OFFSET() * 60_000);
  return [start, end];
}

/** The WHERE for reports matching the filters (the period included), and its parameters. */
function filterSql({ from, to, typeId, serviceId, severity, source }) {
  const [start, end] = bounds(from, to);
  const where = ["r.created_at >= ?", "r.created_at < ?"];
  const params = [start, end];
  const add = (sql, value) => {
    where.push(sql);
    params.push(value);
  };
  if (typeId) add("r.type_id = ?", typeId);
  if (serviceId) add("EXISTS (SELECT 1 FROM report_dispatches d0 WHERE d0.report_id = r.id AND d0.service_id = ?)", serviceId);
  if (severity === "serious") where.push("r.severity IN ('severe', 'fatal')");
  else if (severity) add("r.severity = ?", severity);
  if (source) add("r.source = ?", source);
  return { where: where.join(" AND "), params };
}

/** Metres between two points (haversine). */
function metres(a, b) {
  const R = 6_371_000;
  const rad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * rad;
  const dLng = (b.longitude - a.longitude) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Where reports cluster: each report joins the first hotspot whose centre is
 * within `radius` metres (the centre follows its reports), else starts one.
 * A hotspot needs two reports; the worst come first. `points` are newest
 * first, so a hotspot's place is its latest report's.
 */
export function hotspotsOf(points, { radius = 300, limit = 15 } = {}) {
  const spots = [];
  for (const p of points) {
    const spot = spots.find((s) => metres(s, p) <= radius);
    if (spot) {
      spot.members.push(p);
      spot.latitude = spot.members.reduce((t, m) => t + m.latitude, 0) / spot.members.length;
      spot.longitude = spot.members.reduce((t, m) => t + m.longitude, 0) / spot.members.length;
    } else spots.push({ latitude: p.latitude, longitude: p.longitude, members: [p] });
  }
  return spots
    .filter((s) => s.members.length >= 2)
    .map((s) => ({
      latitude: s.latitude,
      longitude: s.longitude,
      reports: s.members.length,
      serious: s.members.filter((m) => m.severity === "severe" || m.severity === "fatal").length,
      fatal: s.members.filter((m) => m.severity === "fatal").length,
      injured: s.members.reduce((t, m) => t + (m.injured ?? 0), 0),
      place: s.members.find((m) => m.place)?.place ?? null,
      lastAt: s.members[0].createdAt,
    }))
    .sort((a, b) => b.serious - a.serious || b.reports - a.reports || new Date(b.lastAt) - new Date(a.lastAt))
    .slice(0, limit);
}

/** Everything the statistics page, the Excel file and the PDF show. from/to: local "YYYY-MM-DD", inclusive. */
export async function buildStatistics(filters) {
  const { from, to } = filters;
  const f = filterSql(filters);

  const [[k]] = await pool.query(
    `SELECT COUNT(*) AS reports,
            SUM(r.severity IN ('severe', 'fatal')) AS serious,
            SUM(r.severity = 'fatal') AS fatal,
            SUM(COALESCE(r.injured_count, 0)) AS injured,
            SUM(r.status = 'rejected') AS rejected,
            SUM(r.duplicate_of IS NOT NULL) AS duplicates,
            SUM(r.status NOT IN ('cleared', 'closed', 'rejected')) AS stillOpen,
            SUM(r.source = 'staff') AS loggedByStaff,
            SUM(r.reported_by IS NULL AND r.source = 'public') AS anonymous,
            AVG(CASE WHEN r.first_response_at IS NOT NULL THEN TIMESTAMPDIFF(SECOND, r.created_at, r.first_response_at) / 60 END) AS firstResponse,
            AVG(CASE WHEN r.cleared_at IS NOT NULL THEN TIMESTAMPDIFF(SECOND, r.created_at, r.cleared_at) / 60 END) AS toClear,
            SUM(r.first_response_at IS NOT NULL AND r.first_response_at <= r.created_at + INTERVAL 10 MINUTE) AS answeredIn10,
            SUM(r.status <> 'rejected') AS genuine
     FROM reports r WHERE ${f.where}`,
    f.params,
  );

  // per local day
  const [days] = await pool.query(
    `SELECT DATE_FORMAT(${local("r.created_at")}, '%Y-%m-%d') AS day, COUNT(*) AS reports, SUM(r.severity IN ('severe', 'fatal')) AS serious
     FROM reports r WHERE ${f.where} GROUP BY day`,
    f.params,
  );
  const byDayMap = new Map(days.map((d) => [d.day, d]));
  const byDay = [];
  for (let d = new Date(`${from}T00:00:00Z`); d <= new Date(`${to}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) {
    const day = d.toISOString().slice(0, 10);
    const row = byDayMap.get(day);
    byDay.push({ day, reports: n(row?.reports), serious: n(row?.serious) });
  }

  // when they happen: weekday (Monday first) × local hour
  const [cells] = await pool.query(
    `SELECT WEEKDAY(${local("r.created_at")}) AS weekday, HOUR(${local("r.created_at")}) AS hour, COUNT(*) AS reports
     FROM reports r WHERE ${f.where} AND r.status <> 'rejected' GROUP BY weekday, hour`,
    f.params,
  );
  const byWeekHour = Array.from({ length: 7 }, () => Array(24).fill(0));
  for (const c of cells) byWeekHour[n(c.weekday)][n(c.hour)] = n(c.reports);

  const [types] = await pool.query(
    `SELECT t.id, COALESCE(t.name, 'No type') AS name, t.icon, COUNT(*) AS reports,
            SUM(r.severity IN ('severe', 'fatal')) AS serious, SUM(COALESCE(r.injured_count, 0)) AS injured
     FROM reports r LEFT JOIN accident_types t ON t.id = r.type_id
     WHERE ${f.where} GROUP BY t.id, t.name, t.icon ORDER BY reports DESC, name`,
    f.params,
  );

  const [severities] = await pool.query(`SELECT r.severity, COUNT(*) AS reports FROM reports r WHERE ${f.where} GROUP BY r.severity`, f.params);
  const severityCount = new Map(severities.map((s) => [s.severity, n(s.reports)]));

  const [statuses] = await pool.query(`SELECT r.status, COUNT(*) AS reports FROM reports r WHERE ${f.where} GROUP BY r.status`, f.params);
  const statusCount = new Map(statuses.map((s) => [s.status, n(s.reports)]));

  // each service's part in the period's reports: how many, how fast
  const [services] = await pool.query(
    `SELECT s.id, s.name, s.kind, COUNT(*) AS sent,
            SUM(d.status = 'completed') AS completed, SUM(d.status = 'declined') AS declined,
            SUM(d.status NOT IN ('completed', 'declined')) AS working,
            AVG(CASE WHEN d.acknowledged_at IS NOT NULL THEN TIMESTAMPDIFF(SECOND, d.created_at, d.acknowledged_at) / 60 END) AS toAcknowledge,
            AVG(CASE WHEN d.arrived_at IS NOT NULL THEN TIMESTAMPDIFF(SECOND, d.created_at, d.arrived_at) / 60 END) AS toArrive,
            AVG(CASE WHEN d.completed_at IS NOT NULL AND d.arrived_at IS NOT NULL THEN TIMESTAMPDIFF(SECOND, d.arrived_at, d.completed_at) / 60 END) AS onScene
     FROM report_dispatches d
     INNER JOIN reports r ON r.id = d.report_id
     INNER JOIN services s ON s.id = d.service_id
     WHERE ${f.where} GROUP BY s.id, s.name, s.kind ORDER BY sent DESC, s.name`,
    f.params,
  );

  const [rows] = await pool.query(
    `SELECT r.id, r.reference, t.name AS typeName, r.severity, r.status, r.source, r.injured_count AS injuredCount,
            r.vehicles_count AS vehiclesCount, r.people_trapped AS peopleTrapped, r.on_fire AS onFire, r.blocking_road AS blockingRoad,
            r.place, r.latitude, r.longitude,
            (SELECT GROUP_CONCAT(s.name ORDER BY s.name SEPARATOR ', ') FROM report_dispatches d INNER JOIN services s ON s.id = d.service_id
              WHERE d.report_id = r.id AND d.status <> 'declined') AS services,
            r.created_at AS createdAt, r.first_response_at AS firstResponseAt, r.cleared_at AS clearedAt, r.closed_at AS closedAt
     FROM reports r LEFT JOIN accident_types t ON t.id = r.type_id
     WHERE ${f.where} ORDER BY r.created_at DESC, r.id DESC LIMIT 2000`,
    f.params,
  );
  // every real report's place, for the map and the hotspots
  const [pointRows] = await pool.query(
    `SELECT r.id, r.latitude, r.longitude, r.severity, r.injured_count AS injured, r.place, r.created_at AS createdAt
     FROM reports r WHERE ${f.where} AND r.status <> 'rejected' ORDER BY r.created_at DESC LIMIT 3000`,
    f.params,
  );
  const points = pointRows.map((p) => ({ ...p, latitude: Number(p.latitude), longitude: Number(p.longitude), injured: p.injured === null ? null : Number(p.injured) }));

  const total = n(k.reports);
  return {
    period: { from, to, days: byDay.length, utcOffsetMinutes: OFFSET() },
    kpis: {
      reports: total,
      serious: n(k.serious),
      fatal: n(k.fatal),
      injured: n(k.injured),
      rejected: n(k.rejected),
      duplicates: n(k.duplicates),
      stillOpen: n(k.stillOpen),
      loggedByStaff: n(k.loggedByStaff),
      anonymous: n(k.anonymous),
      firstResponseMinutes: minutes(k.firstResponse),
      toClearMinutes: minutes(k.toClear),
      // share of real reports a service answered within 10 minutes, or null when there were none
      answeredIn10Percent: n(k.genuine) ? Math.round((n(k.answeredIn10) / n(k.genuine)) * 100) : null,
    },
    byDay,
    byWeekHour,
    byType: types.map((t) => ({ id: t.id, name: t.name, icon: t.icon, reports: n(t.reports), serious: n(t.serious), injured: n(t.injured) })),
    bySeverity: ["fatal", "severe", "moderate", "minor"].map((severity) => ({ severity, reports: severityCount.get(severity) ?? 0 })),
    byStatus: ["received", "verified", "responding", "on_scene", "cleared", "closed", "rejected"].map((status) => ({ status, reports: statusCount.get(status) ?? 0 })),
    byService: services.map((s) => ({
      id: s.id,
      name: s.name,
      kind: s.kind,
      sent: n(s.sent),
      completed: n(s.completed),
      declined: n(s.declined),
      working: n(s.working),
      toAcknowledgeMinutes: minutes(s.toAcknowledge),
      toArriveMinutes: minutes(s.toArrive),
      onSceneMinutes: minutes(s.onScene),
    })),
    hotspots: hotspotsOf(points),
    points: points.map((p) => ({ id: p.id, latitude: p.latitude, longitude: p.longitude, serious: p.severity === "severe" || p.severity === "fatal" })),
    reports: rows.map((r) => ({
      ...r,
      latitude: Number(r.latitude),
      longitude: Number(r.longitude),
      peopleTrapped: !!r.peopleTrapped,
      onFire: !!r.onFire,
      blockingRoad: !!r.blockingRoad,
    })),
    truncated: rows.length === 2000 && total > 2000,
  };
}
