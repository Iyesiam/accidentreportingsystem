import { withTransaction } from "../db/pool.js";
import { findReport, insertReport, newVisitorKey, sendToService } from "../db/reports.js";
import { claimAttachments } from "./attachments.js";
import { routeReport } from "./routing.js";

/**
 * Saves a new report and sends it at once to the services it calls for
 * (src/services/routing.js); with none, it waits in the admins' queue.
 * `input` from parseReportInput. Returns the stored report with its private link's key.
 */
export async function createReport(input, { reportedBy = null, source = "public", files = [] }) {
  const services = await routeReport(input);
  const visitorKey = newVisitorKey();
  const id = await withTransaction(async (db) => {
    const reportId = await insertReport(db, { ...input, reportedBy, source, visitorKey, queue: services.length ? "services" : "admins" });
    for (const service of services) await sendToService(db, reportId, service.id);
    await claimAttachments(db, files, reportId);
    return reportId;
  });
  return { report: await findReport(id), key: visitorKey };
}
