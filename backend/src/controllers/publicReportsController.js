import { withTransaction } from "../db/pool.js";
import { activeTypes } from "../db/accidentTypes.js";
import { FINISHED, REFERENCE_RE, addUpdate, findKeyByPhone, findReport, findReportByKey, lockReport, reportsOf } from "../db/reports.js";
import { HttpError } from "../utils/http.js";
import { parsePhone, parseText } from "../utils/validate.js";
import { claimAttachments, parseAttachments } from "../services/attachments.js";
import { createReport } from "../services/newReport.js";
import { parseReportInput } from "../services/reportInput.js";
import { reporterPage } from "../services/reporterView.js";

// Reporting an accident: open to anyone, signed in or not. The report is sent
// to the services at once; the reporter follows it from its private link
// (/r/<key>), the only thing that opens it, and can add messages, photos and
// videos there. Signed-in reporters also find their reports in their account.

async function byKey(req) {
  const report = await findReportByKey(req.params.key);
  if (!report) throw new HttpError(404, "This link does not open a report. Check that it was copied in full.");
  return report;
}

// GET /public/types — what a reporter picks from
export async function types(req, res) {
  res.json({ types: await activeTypes() });
}

// POST /public/reports { typeId, severity, latitude, longitude, accuracy?, place?, description?,
//   injuredCount?, vehiclesCount?, peopleTrapped?, onFire?, blockingRoad?, occurredAt?, name?, phone?, attachments?, website? }
// `website` is a field people never see: only robots fill it in.
export async function create(req, res) {
  if (req.body.website) throw new HttpError(400, "Your report could not be sent");
  const input = await parseReportInput(req.body);
  const files = await parseAttachments(req.body.attachments);
  const { report, key } = await createReport(input, { reportedBy: req.user?.id ?? null, files });
  const page = await reporterPage(report, req.user?.id ?? null);
  res.status(201).json({
    message: report.dispatches.length ? `Sent to ${report.dispatches.map((d) => d.serviceName).join(", ")}` : "Sent to the control room",
    key,
    ...page,
  });
}

// GET /public/reports/:key — the report as its reporter sees it
export async function show(req, res) {
  const report = await byKey(req);
  res.json({ key: req.params.key, ...(await reporterPage(report, report.reportedBy)) });
}

// POST /public/reports/:key/messages { comment, attachments? } — more about what happened, or a question
export async function message(req, res) {
  const files = await parseAttachments(req.body.attachments);
  const comment = files.length && !String(req.body.comment ?? "").trim() ? "Sent more photos or videos" : parseText(req.body.comment, "Your message", { min: 1, max: 2000 });
  const report = await byKey(req);
  if (FINISHED.includes(report.status)) throw new HttpError(409, "This report is closed. If something new happened, send a new report.");
  await withTransaction(async (db) => {
    await lockReport(db, report.id);
    const updateId = await addUpdate(db, report.id, { authorId: report.reportedBy, comment });
    await claimAttachments(db, files, report.id, updateId);
  });
  res.status(201).json({ message: "Sent", key: req.params.key, ...(await reporterPage(await findReport(report.id), report.reportedBy)) });
}

// POST /public/reports/find { reference, phone } — the private link again, for someone who lost it
export async function find(req, res) {
  const reference = String(req.body.reference ?? "").trim().toUpperCase().replace(/^#/, "");
  const phone = parsePhone(req.body.phone, { required: true });
  const key = REFERENCE_RE.test(reference) ? await findKeyByPhone(reference, phone) : null;
  // the same answer whether the reference or the phone is wrong
  if (!key) throw new HttpError(404, "No report matches this reference and phone number");
  res.json({ key });
}

// GET /me/reports — a signed-in reporter's reports, each with its link's key
export async function mine(req, res) {
  res.json({ reports: await reportsOf(req.user.id) });
}
