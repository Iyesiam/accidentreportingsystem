import { reportUpdates } from "../db/reports.js";
import { attachmentsOf } from "./attachments.js";

// What the person who sent a report sees of it, on its private link or in
// their account: where it stands in plain words, each service's progress, the
// messages meant for them, never staff's internal notes or names.

export const REPORTER_STATUS = {
  received: "Received: alerting help",
  verified: "Confirmed: help is being sent",
  responding: "Help is on the way",
  on_scene: "Help is at the scene",
  cleared: "The scene is cleared",
  closed: "Closed",
  rejected: "Closed",
};

export const DISPATCH_LABEL = {
  notified: "Alerted",
  acknowledged: "Has seen it",
  en_route: "On the way",
  on_scene: "At the scene",
  completed: "Done",
};

/** The four steps the reporter's timeline shows, each with when it happened (null: not yet). */
function steps(report) {
  const open = report.dispatches.filter((d) => d.status !== "declined");
  const first = (key) => open.map((d) => d[key]).filter(Boolean).sort()[0] ?? null;
  return [
    { key: "received", label: "Report received", at: report.createdAt },
    { key: "responding", label: "Help on the way", at: first("acknowledgedAt") },
    { key: "on_scene", label: "Help at the scene", at: first("arrivedAt") },
    { key: "cleared", label: "Scene cleared", at: report.clearedAt },
  ];
}

export function forReporter(report, attachments = []) {
  const why =
    report.status === "rejected"
      ? report.duplicateOfReference
        ? "Someone had already reported this accident; services are working on that report."
        : "Services could not confirm this accident."
      : null;
  return {
    reference: report.reference,
    typeName: report.typeName,
    typeIcon: report.typeIcon,
    description: report.description,
    severity: report.severity,
    injuredCount: report.injuredCount,
    vehiclesCount: report.vehiclesCount,
    peopleTrapped: report.peopleTrapped,
    onFire: report.onFire,
    blockingRoad: report.blockingRoad,
    latitude: report.latitude,
    longitude: report.longitude,
    place: report.place,
    occurredAt: report.occurredAt,
    createdAt: report.createdAt,
    status: report.status,
    statusLabel: REPORTER_STATUS[report.status],
    why,
    finished: report.status === "closed" || report.status === "rejected",
    steps: steps(report),
    services: report.dispatches
      .filter((d) => d.status !== "declined")
      .map((d) => ({ name: d.serviceName, kind: d.serviceKind, phone: d.servicePhone, status: d.status, statusLabel: DISPATCH_LABEL[d.status] })),
    attachments,
    contactName: report.reporterName,
    hasPhone: !!report.reporterPhone,
  };
}

/** The messages meant for the reporter. `userId`: the signed-in reporter; null for a guest, whose own messages have no author. */
export async function thread(report, userId) {
  const [updates, files] = await Promise.all([reportUpdates(report.id, { publicOnly: true }), attachmentsOf(report.id)]);
  return updates.map((u) => {
    const mine = userId ? u.authorId === userId : u.authorId === null;
    return {
      id: u.id,
      mine,
      author: mine ? "You" : u.authorServiceName ?? "The control room",
      comment: u.comment,
      attachments: files.byUpdate.get(u.id) ?? [],
      createdAt: u.createdAt,
    };
  });
}

/** The whole page's data for the reporter. */
export async function reporterPage(report, userId) {
  const files = await attachmentsOf(report.id);
  return { report: forReporter(report, files.report), messages: await thread(report, userId) };
}
