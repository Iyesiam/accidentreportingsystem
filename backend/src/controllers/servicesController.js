import { SERVICE_KINDS, findService, findServiceByName, insertService, listServices, restoreService, setServiceActive, softDeleteService, updateService } from "../db/services.js";
import { HttpError } from "../utils/http.js";
import { oneOf, parseId, parseOptionalText, parsePaging, parsePhone, parseSearch, parseText } from "../utils/validate.js";

// Services: the bodies reports are sent to (police, ambulance, fire and
// rescue…). Admins keep the list. Like every record: create, edit, activate or
// deactivate, soft delete and restore. A switched-off service gets no new
// reports but keeps the ones it worked.

async function loadService(req, { deleted = false } = {}) {
  const service = await findService(parseId(req.params.id, "service id"), { includeDeleted: deleted });
  if (!service || !!service.deletedAt !== deleted) throw new HttpError(404, "Service not found");
  return service;
}

function parseBody(body) {
  return {
    name: parseText(body.name, "A name", { min: 2, max: 100 }),
    kind: oneOf(body.kind, SERVICE_KINDS, "kind", "other"),
    description: parseOptionalText(body.description, "The description", 255),
    phone: parsePhone(body.phone),
  };
}

// GET /admin/services?search=&kind=&active=true|false&deleted=true&sort=name|kind|createdAt|activeCount&order=&page=&limit=
export async function getServices(req, res) {
  const active = req.query.active === "true" ? true : req.query.active === "false" ? false : undefined;
  res.json(
    await listServices({
      search: parseSearch(req.query.search),
      kind: oneOf(req.query.kind, SERVICE_KINDS, "kind"),
      active,
      deleted: req.query.deleted === "true",
      sort: req.query.sort,
      order: req.query.order,
      ...parsePaging(req.query, { defaultLimit: 50 }),
    }),
  );
}

// GET /admin/services/:id
export async function getService(req, res) {
  res.json({ service: await loadService(req) });
}

// POST /admin/services { name, kind, description?, phone? }
export async function createService(req, res) {
  const body = parseBody(req.body);
  const taken = await findServiceByName(body.name);
  if (taken) throw new HttpError(409, taken.deletedAt ? "A deleted service already uses this name. Restore it instead." : "A service with this name already exists");
  const id = await insertService(body);
  res.status(201).json({ message: "Service created", service: await findService(id) });
}

// PUT /admin/services/:id
export async function editService(req, res) {
  const service = await loadService(req);
  const body = parseBody(req.body);
  const taken = await findServiceByName(body.name);
  if (taken && taken.id !== service.id) throw new HttpError(409, "Another service already uses this name");
  await updateService(service.id, body);
  res.json({ message: "Service saved", service: await findService(service.id) });
}

// PUT /admin/services/:id/activate
export async function activateService(req, res) {
  const service = await loadService(req);
  await setServiceActive(service.id, true);
  res.json({ message: "Service switched on", service: await findService(service.id) });
}

// PUT /admin/services/:id/deactivate — no new reports reach it
export async function deactivateService(req, res) {
  const service = await loadService(req);
  await setServiceActive(service.id, false);
  res.json({ message: "Service switched off: it gets no new reports", service: await findService(service.id) });
}

// DELETE /admin/services/:id — soft delete; a service still working reports must finish them first
export async function deleteService(req, res) {
  const service = await loadService(req);
  if (service.activeCount > 0) throw new HttpError(409, `${service.name} is still working ${service.activeCount} report${service.activeCount === 1 ? "" : "s"}. Finish or reroute them first.`);
  await softDeleteService(service.id);
  res.json({ message: "Service deleted" });
}

// PUT /admin/services/:id/restore — comes back switched off
export async function restoreDeletedService(req, res) {
  const service = await loadService(req, { deleted: true });
  await restoreService(service.id);
  res.json({ message: "Service restored (switched off)", service: await findService(service.id) });
}
