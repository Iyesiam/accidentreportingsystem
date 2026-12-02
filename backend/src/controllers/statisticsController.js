import { findType } from "../db/accidentTypes.js";
import { SEVERITIES } from "../db/reports.js";
import { findService } from "../db/services.js";
import { buildStatistics } from "../db/statistics.js";
import { statisticsWorkbook } from "../exports/excel.js";
import { fileName, sendFile } from "../pdf/kit.js";
import { statisticsPdf } from "../pdf/statistics.js";
import { HttpError } from "../utils/http.js";
import { oneOf, parseId } from "../utils/validate.js";

// The statistics module: accidents over a chosen period (dashboards,
// hotspots, response times), on the page and as Excel or PDF. GET only, so
// nothing here changes data.

const MAX_DAYS = 366;
const SEVERITY_WORDS = { serious: "Badly hurt or worse", fatal: "Possible deaths", severe: "Badly hurt", moderate: "Someone hurt", minor: "No one hurt" };

function day(value, label) {
  const text = String(value ?? "");
  const date = new Date(`${text}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text) {
    throw new HttpError(400, `${label} must be a date (YYYY-MM-DD)`);
  }
  return text;
}

/** The period and filters from the query string, with the words that describe them. */
async function parseQuery(query) {
  const today = new Date().toISOString().slice(0, 10);
  const to = query.to ? day(query.to, "The end date") : today;
  const from = query.from ? day(query.from, "The start date") : new Date(Date.parse(`${to}T00:00:00Z`) - 29 * 86400_000).toISOString().slice(0, 10);
  if (from > to) throw new HttpError(400, "The start date must be before the end date");
  if ((Date.parse(to) - Date.parse(from)) / 86400_000 + 1 > MAX_DAYS) throw new HttpError(400, `Statistics cover at most ${MAX_DAYS} days`);

  const filters = { from, to };
  const words = [];
  if (query.typeId) {
    const type = await findType(parseId(query.typeId, "accident type"), { includeDeleted: true });
    if (!type) throw new HttpError(400, "That accident type does not exist");
    filters.typeId = type.id;
    words.push(`Type: ${type.name}`);
  }
  if (query.serviceId) {
    const service = await findService(parseId(query.serviceId, "service"), { includeDeleted: true });
    if (!service) throw new HttpError(400, "That service does not exist");
    filters.serviceId = service.id;
    words.push(`Sent to ${service.name}`);
  }
  filters.severity = oneOf(query.severity, [...SEVERITIES, "serious"], "severity");
  if (filters.severity) words.push(SEVERITY_WORDS[filters.severity]);
  filters.source = oneOf(query.source, ["public", "staff"], "source");
  if (filters.source) words.push(filters.source === "public" ? "Sent by the public" : "Logged by staff");
  return { filters, words };
}

// GET /admin/statistics?from=&to=&typeId=&serviceId=&severity=&source=
export async function getStatistics(req, res) {
  const { filters, words } = await parseQuery(req.query);
  res.json({ ...(await buildStatistics(filters)), filters: words });
}

// GET /admin/statistics/export.xlsx?…
export async function exportExcel(req, res) {
  const { filters, words } = await parseQuery(req.query);
  const buffer = await statisticsWorkbook(await buildStatistics(filters), { filters: words, generatedBy: req.user.fullName });
  sendFile(res, buffer, fileName("xlsx", "RoadAlert Accidents", filters.from, "to", filters.to), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
}

// GET /admin/statistics/export.pdf?…
export async function exportPdf(req, res) {
  const { filters, words } = await parseQuery(req.query);
  const buffer = await statisticsPdf(await buildStatistics(filters), { filters: words, generatedBy: req.user.fullName });
  sendFile(res, buffer, fileName("pdf", "RoadAlert Accidents", filters.from, "to", filters.to), "application/pdf");
}
