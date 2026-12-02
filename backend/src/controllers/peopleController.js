import { findUserById, getUserAccess, getUserStats, listUsers } from "../db/users.js";
import { listReports, reportCountsFor, reportSummary } from "../db/reports.js";
import { isHiddenUser } from "../db/visibility.js";
import { TIER } from "../config/permissions.js";
import { HttpError } from "../utils/http.js";
import { USER_STATUSES, parseId, parsePaging, parseSearch } from "../utils/validate.js";

// ── Reporters: people who signed up to follow their reports ──

// GET /admin/reporters?search=&status=&sort=&order=&page=&limit=
export async function getReporters(req, res) {
  const { status, sort, order } = req.query;
  if (status && !USER_STATUSES.includes(status)) throw new HttpError(400, "Invalid status");
  const result = await listUsers({ search: parseSearch(req.query.search), status, customersOnly: true, sort, order, ...parsePaging(req.query) });
  const counts = await reportCountsFor(result.users.map((u) => u.id));
  res.json({ ...result, users: result.users.map((u) => ({ ...u, reports: counts.get(u.id) ?? { total: 0, open: 0 } })) });
}

// GET /admin/reporters/:id — the reporter and the reports they sent
export async function getReporter(req, res) {
  const id = parseId(req.params.id, "reporter id");
  const user = (await isHiddenUser(id)) ? null : await findUserById(id);
  if (!user || (await getUserAccess(id)).tier !== TIER.CUSTOMER) throw new HttpError(404, "Reporter not found");
  const reports = await listReports({ reportedBy: id, sort: "newest", page: 1, limit: 100 });
  res.json({ reporter: user, reports: reports.reports, reportTotal: reports.total });
}

// GET /admin/overview — the headline numbers (the full dashboards come with the statistics module)
export async function getOverview(req, res) {
  const [summary, reporters] = await Promise.all([reportSummary(), getUserStats({ customersOnly: true })]);
  res.json({ summary, reporters });
}
