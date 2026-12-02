import { servicesForType } from "../db/accidentTypes.js";
import { activeServicesOfKinds } from "../db/services.js";

// Which services a new report goes to. The accident type names its services
// (every type goes to the police in the starting list); what the reporter
// says adds more: anyone hurt or trapped brings every medical service, a fire
// or someone trapped brings fire and rescue. Only active services count. A
// report nothing matches waits in the admins' queue for someone to route it.

/** The kinds of service the reported details call for, beyond the type's own. */
export function kindsFor({ severity, injuredCount, peopleTrapped, onFire }) {
  const kinds = new Set();
  if (severity !== "minor" || (injuredCount ?? 0) > 0 || peopleTrapped) kinds.add("medical");
  if (onFire || peopleTrapped) kinds.add("fire");
  return [...kinds];
}

/** The services to send a new report to: [{ id, name, kind }], each once. */
export async function routeReport(report) {
  const [byType, byDetails] = await Promise.all([report.typeId ? servicesForType(report.typeId) : [], activeServicesOfKinds(kindsFor(report))]);
  const services = new Map();
  for (const s of [...byType, ...byDetails]) services.set(s.id, s);
  return [...services.values()];
}
