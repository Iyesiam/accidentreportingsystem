import { withTransaction } from "../db/pool.js";
import { TYPE_ICONS, findType, findTypeByName, insertType, listTypes, restoreType, setTypeActive, softDeleteType, updateType } from "../db/accidentTypes.js";
import { findService } from "../db/services.js";
import { HttpError } from "../utils/http.js";
import { oneOf, parseId, parseIdList, parseOptionalText, parsePaging, parseSearch, parseText } from "../utils/validate.js";

// Accident types: the big buttons a reporter taps ("Collision", "Motorcycle"…),
// each with the services its reports are sent to. Admins keep the list.

async function loadType(req, { deleted = false } = {}) {
  const type = await findType(parseId(req.params.id, "type id"), { includeDeleted: deleted });
  if (!type || !!type.deletedAt !== deleted) throw new HttpError(404, "Accident type not found");
  return type;
}

async function parseBody(body) {
  const serviceIds = parseIdList(body.serviceIds ?? [], "serviceIds");
  for (const id of serviceIds) if (!(await findService(id))) throw new HttpError(400, "One of the services does not exist");
  const sortOrder = Number(body.sortOrder ?? 0);
  if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 999) throw new HttpError(400, "The order must be a whole number from 0 to 999");
  return {
    name: parseText(body.name, "A name", { min: 2, max: 80 }),
    description: parseOptionalText(body.description, "The description", 255),
    icon: oneOf(body.icon, TYPE_ICONS, "icon", "car"),
    sortOrder,
    serviceIds,
  };
}

// GET /admin/accident-types?search=&active=&deleted=true&sort=order|name|createdAt|reportCount&order=&page=&limit=
export async function getTypes(req, res) {
  const active = req.query.active === "true" ? true : req.query.active === "false" ? false : undefined;
  res.json({
    ...(await listTypes({ search: parseSearch(req.query.search), active, deleted: req.query.deleted === "true", sort: req.query.sort, order: req.query.order, ...parsePaging(req.query, { defaultLimit: 50 }) })),
    icons: TYPE_ICONS,
  });
}

export async function getType(req, res) {
  res.json({ type: await loadType(req), icons: TYPE_ICONS });
}

// POST /admin/accident-types { name, description?, icon, sortOrder?, serviceIds }
export async function createType(req, res) {
  const body = await parseBody(req.body);
  const taken = await findTypeByName(body.name);
  if (taken) throw new HttpError(409, taken.deletedAt ? "A deleted type already uses this name. Restore it instead." : "A type with this name already exists");
  const id = await withTransaction((db) => insertType(db, body));
  res.status(201).json({ message: "Accident type created", type: await findType(id) });
}

export async function editType(req, res) {
  const type = await loadType(req);
  const body = await parseBody(req.body);
  const taken = await findTypeByName(body.name);
  if (taken && taken.id !== type.id) throw new HttpError(409, "Another type already uses this name");
  await withTransaction((db) => updateType(db, type.id, body));
  res.json({ message: "Accident type saved", type: await findType(type.id) });
}

export async function activateType(req, res) {
  const type = await loadType(req);
  await setTypeActive(type.id, true);
  res.json({ message: "Shown to reporters again", type: await findType(type.id) });
}

export async function deactivateType(req, res) {
  const type = await loadType(req);
  await setTypeActive(type.id, false);
  res.json({ message: "Hidden from reporters", type: await findType(type.id) });
}

export async function deleteType(req, res) {
  const type = await loadType(req);
  await softDeleteType(type.id);
  res.json({ message: "Accident type deleted" });
}

export async function restoreDeletedType(req, res) {
  const type = await loadType(req, { deleted: true });
  await restoreType(type.id);
  res.json({ message: "Accident type restored (hidden from reporters)", type: await findType(type.id) });
}
