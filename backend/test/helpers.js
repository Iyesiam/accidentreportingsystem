// Shared setup for the integration tests. `npm test` points them at a separate
// database (DB_NAME=roadalert_test), which is created, migrated and emptied here,
// and runs the files one at a time because they share that database.
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { env } from "../src/config/env.js";
import { migrate } from "../src/db/migrate.js";

export const PASSWORD = "correct-horse-battery";

// What migration 003 starts every installation with
const STARTER_SERVICES = ["Traffic police", "Ambulance", "Fire and rescue"];
const STARTER_TYPES = ["Collision", "Motorcycle", "Pedestrian hit", "Bus or truck", "Rollover or off the road", "Vehicle on fire", "Something else"];

// Children first: these tables keep their rows when a user is deleted (RESTRICT)
const TABLES = ["audit_log", "report_attachments", "report_updates", "report_dispatches", "reports", "auth_sessions", "users"];

/**
 * Migrates and empties the test database, seeds the roles, and starts the API
 * on a free port. Returns the helpers the tests use; call `stop()` in after().
 */
export async function startSuite() {
  assert.match(env.db.name, /_test$/, "tests empty the users table: run them with npm test (DB_NAME=roadalert_test)");
  await migrate();

  // Imported after migrate() so the pool connects to a database that exists
  const { pool, withTransaction } = await import("../src/db/pool.js");
  const { seedAccessControl } = await import("../src/db/seed.js");
  const { createUser, setUserRoles } = await import("../src/db/users.js");
  const { findRoleByName, listPermissions } = await import("../src/db/roles.js");
  const { ROLE } = await import("../src/config/permissions.js");
  const { default: app } = await import("../src/app.js");

  /** Back to a fresh install: no accounts or reports, only the system roles and the starting services and types. */
  async function cleanup() {
    for (const table of TABLES) await pool.query(`DELETE FROM ${table}`);
    await pool.query("DELETE FROM roles WHERE is_system = 0");
    await pool.query("DELETE FROM accident_types WHERE name NOT IN (?)", [STARTER_TYPES]);
    await pool.query("DELETE FROM services WHERE name NOT IN (?)", [STARTER_SERVICES]);
    await pool.query("UPDATE accident_types SET is_active = 1, deleted_at = NULL");
    await pool.query("UPDATE services SET is_active = 1, deleted_at = NULL, phone = NULL");
  }

  await seedAccessControl();
  await cleanup();

  const roleId = {};
  const permissionId = {};
  for (const name of Object.values(ROLE)) roleId[name] = (await findRoleByName(name)).id;
  for (const p of await listPermissions()) permissionId[p.name] = p.id;

  const server = app.listen(0);
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  async function api(method, path, { token, body } = {}) {
    const res = await fetch(baseUrl + path, {
      method,
      headers: {
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: await res.json().catch(() => null), headers: res.headers };
  }

  /** The starting services and accident types by name: { police, ambulance, fire }, { Collision: id, … }. */
  async function starters() {
    const [services] = await pool.query("SELECT id, kind FROM services");
    const [types] = await pool.query("SELECT id, name FROM accident_types");
    return {
      service: Object.fromEntries(services.map((s) => [s.kind, s.id])),
      type: Object.fromEntries(types.map((t) => [t.name, t.id])),
    };
  }

  /** Inserts a user with one role (and a service, for service staff) and signs in; returns { id, token }. */
  async function userWithRole(name, role, { serviceId = null } = {}) {
    const email = `${name}@roadalert.test`;
    const passwordHash = await bcrypt.hash(PASSWORD, 4);
    const id = await withTransaction(async (db) => {
      const userId = await createUser({ email, passwordHash, fullName: `${name[0].toUpperCase()}${name.slice(1)} Tester`, serviceId }, db);
      await setUserRoles(userId, [roleId[role]], db);
      return userId;
    });
    const res = await api("POST", "/auth/login", { body: { email, password: PASSWORD } });
    assert.equal(res.status, 200);
    return { id, token: res.body.token };
  }

  /** Always releases the server and the pool, or a failed run hangs instead of exiting. */
  async function stop() {
    try {
      await cleanup();
    } finally {
      server.close();
      await pool.end();
    }
  }

  return { api, userWithRole, starters, cleanup, stop, pool, roleId, permissionId, seedAccessControl, baseUrl };
}
