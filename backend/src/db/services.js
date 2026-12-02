import { pool, pagedQuery } from "./pool.js";

export const SERVICE_KINDS = ["police", "medical", "fire", "roads", "insurance", "other"];

const SELECT = `
  SELECT s.id, s.name, s.kind, s.description, s.phone, s.is_active AS isActive,
         s.created_at AS createdAt, s.updated_at AS updatedAt, s.deleted_at AS deletedAt,
         (SELECT COUNT(*) FROM users u WHERE u.service_id = s.id AND u.deleted_at IS NULL) AS staffCount,
         (SELECT COUNT(*) FROM report_dispatches d WHERE d.service_id = s.id) AS dispatchCount,
         (SELECT COUNT(*) FROM report_dispatches d WHERE d.service_id = s.id AND d.status NOT IN ('completed', 'declined')) AS activeCount`;
const FROM = "FROM services s";

const toService = (row) =>
  row
    ? { ...row, isActive: !!row.isActive, staffCount: Number(row.staffCount), dispatchCount: Number(row.dispatchCount), activeCount: Number(row.activeCount) }
    : null;

const SORT = { name: "s.name", kind: "s.kind, s.name", createdAt: "s.created_at", activeCount: "activeCount" };

export async function listServices({ search, active, kind, deleted = false, sort = "name", order = "asc", page = 1, limit = 20 }) {
  const where = [deleted ? "s.deleted_at IS NOT NULL" : "s.deleted_at IS NULL"];
  const params = [];
  if (active !== undefined) {
    where.push("s.is_active = ?");
    params.push(active ? 1 : 0);
  }
  if (kind) {
    where.push("s.kind = ?");
    params.push(kind);
  }
  if (search) {
    where.push("(s.name LIKE ? OR s.description LIKE ?)");
    params.push(`%${search}%`, `%${search}%`);
  }
  const orderSql = `${SORT[sort] ?? SORT.name} ${order === "desc" ? "DESC" : "ASC"}, s.id ASC`;
  const result = await pagedQuery({ select: SELECT, from: FROM, where, params, orderSql, page, limit });
  return { services: result.rows.map(toService), total: result.total, page, limit, pages: result.pages };
}

/** Every service that can take reports now, by name. */
export async function activeServices() {
  const [rows] = await pool.execute("SELECT id, name, kind, phone FROM services WHERE is_active = 1 AND deleted_at IS NULL ORDER BY name");
  return rows;
}

/** The active services of these kinds. */
export async function activeServicesOfKinds(kinds) {
  if (kinds.length === 0) return [];
  const [rows] = await pool.query("SELECT id, name, kind FROM services WHERE is_active = 1 AND deleted_at IS NULL AND kind IN (?)", [kinds]);
  return rows;
}

export async function findService(id, { includeDeleted = false } = {}, db = pool) {
  const [rows] = await db.execute(`${SELECT} ${FROM} WHERE s.id = ? ${includeDeleted ? "" : "AND s.deleted_at IS NULL"}`, [id]);
  return toService(rows[0]);
}

/** Finds the service even when soft-deleted: the name stays reserved. */
export async function findServiceByName(name) {
  const [rows] = await pool.execute(`${SELECT} ${FROM} WHERE s.name = ?`, [name]);
  return toService(rows[0]);
}

export async function insertService({ name, kind, description, phone }) {
  const [result] = await pool.execute("INSERT INTO services (name, kind, description, phone) VALUES (?, ?, ?, ?)", [name, kind, description, phone]);
  return result.insertId;
}

export async function updateService(id, { name, kind, description, phone }) {
  await pool.execute("UPDATE services SET name = ?, kind = ?, description = ?, phone = ? WHERE id = ?", [name, kind, description, phone, id]);
}

export async function setServiceActive(id, isActive) {
  await pool.execute("UPDATE services SET is_active = ? WHERE id = ?", [isActive ? 1 : 0, id]);
}

export async function softDeleteService(id) {
  await pool.execute("UPDATE services SET deleted_at = UTC_TIMESTAMP(), is_active = 0 WHERE id = ?", [id]);
}

export async function restoreService(id) {
  await pool.execute("UPDATE services SET deleted_at = NULL WHERE id = ?", [id]);
}
