import { pool, pagedQuery } from "./pool.js";

/** The pictures the app can show on a type's button (the frontend maps each to an icon). */
export const TYPE_ICONS = ["car", "bike", "walk", "truck", "bus", "rollover", "fire", "alert"];

const SELECT = `
  SELECT t.id, t.name, t.description, t.icon, t.sort_order AS sortOrder, t.is_active AS isActive,
         t.created_at AS createdAt, t.updated_at AS updatedAt, t.deleted_at AS deletedAt,
         (SELECT COUNT(*) FROM reports r WHERE r.type_id = t.id) AS reportCount`;
const FROM = "FROM accident_types t";

const toType = (row) => (row ? { ...row, isActive: !!row.isActive, reportCount: Number(row.reportCount) } : null);

/** Adds services: [{ id, name, kind }] to each type, in one query. */
async function withServices(types) {
  if (types.length === 0) return types;
  const [rows] = await pool.query(
    `SELECT ats.type_id AS typeId, s.id, s.name, s.kind, (s.is_active = 1 AND s.deleted_at IS NULL) AS active
     FROM accident_type_services ats INNER JOIN services s ON s.id = ats.service_id
     WHERE ats.type_id IN (?) ORDER BY s.name`,
    [types.map((t) => t.id)],
  );
  const byType = new Map(types.map((t) => [t.id, []]));
  for (const r of rows) byType.get(r.typeId).push({ id: r.id, name: r.name, kind: r.kind, active: !!r.active });
  return types.map((t) => ({ ...t, services: byType.get(t.id) }));
}

const SORT = { order: "t.sort_order, t.name", name: "t.name", createdAt: "t.created_at", reportCount: "reportCount" };

export async function listTypes({ search, active, deleted = false, sort = "order", order = "asc", page = 1, limit = 50 }) {
  const where = [deleted ? "t.deleted_at IS NOT NULL" : "t.deleted_at IS NULL"];
  const params = [];
  if (active !== undefined) {
    where.push("t.is_active = ?");
    params.push(active ? 1 : 0);
  }
  if (search) {
    where.push("(t.name LIKE ? OR t.description LIKE ?)");
    params.push(`%${search}%`, `%${search}%`);
  }
  const direction = order === "desc" ? "DESC" : "ASC";
  const orderSql = `${(SORT[sort] ?? SORT.order).split(", ").map((c) => `${c} ${direction}`).join(", ")}, t.id ASC`;
  const result = await pagedQuery({ select: SELECT, from: FROM, where, params, orderSql, page, limit });
  return { types: await withServices(result.rows.map(toType)), total: result.total, page, limit, pages: result.pages };
}

/** What a reporter picks from: the active types, in their order. */
export async function activeTypes() {
  const [rows] = await pool.execute(
    "SELECT id, name, description, icon FROM accident_types WHERE is_active = 1 AND deleted_at IS NULL ORDER BY sort_order, name",
  );
  return rows;
}

export async function findType(id, { includeDeleted = false } = {}) {
  const [rows] = await pool.execute(`${SELECT} ${FROM} WHERE t.id = ? ${includeDeleted ? "" : "AND t.deleted_at IS NULL"}`, [id]);
  const type = toType(rows[0]);
  return type ? (await withServices([type]))[0] : null;
}

/** Finds the type even when soft-deleted: the name stays reserved. */
export async function findTypeByName(name) {
  const [rows] = await pool.execute(`${SELECT} ${FROM} WHERE t.name = ?`, [name]);
  return toType(rows[0]);
}

async function setServices(db, typeId, serviceIds) {
  await db.execute("DELETE FROM accident_type_services WHERE type_id = ?", [typeId]);
  for (const serviceId of serviceIds) await db.execute("INSERT INTO accident_type_services (type_id, service_id) VALUES (?, ?)", [typeId, serviceId]);
}

export async function insertType(db, { name, description, icon, sortOrder, serviceIds }) {
  const [result] = await db.execute("INSERT INTO accident_types (name, description, icon, sort_order) VALUES (?, ?, ?, ?)", [name, description, icon, sortOrder]);
  await setServices(db, result.insertId, serviceIds);
  return result.insertId;
}

export async function updateType(db, id, { name, description, icon, sortOrder, serviceIds }) {
  await db.execute("UPDATE accident_types SET name = ?, description = ?, icon = ?, sort_order = ? WHERE id = ?", [name, description, icon, sortOrder, id]);
  await setServices(db, id, serviceIds);
}

export async function setTypeActive(id, isActive) {
  await pool.execute("UPDATE accident_types SET is_active = ? WHERE id = ?", [isActive ? 1 : 0, id]);
}

export async function softDeleteType(id) {
  await pool.execute("UPDATE accident_types SET deleted_at = UTC_TIMESTAMP(), is_active = 0 WHERE id = ?", [id]);
}

export async function restoreType(id) {
  await pool.execute("UPDATE accident_types SET deleted_at = NULL WHERE id = ?", [id]);
}

/** The active services a type is sent to. */
export async function servicesForType(typeId) {
  const [rows] = await pool.execute(
    `SELECT s.id, s.name, s.kind FROM accident_type_services ats INNER JOIN services s ON s.id = ats.service_id
     WHERE ats.type_id = ? AND s.is_active = 1 AND s.deleted_at IS NULL`,
    [typeId],
  );
  return rows;
}
