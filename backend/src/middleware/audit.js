import { pool } from "../db/pool.js";

// The audit log: every successful change (POST, PUT, PATCH, DELETE) made
// through the staff API is recorded once the response has gone out, with who
// made it, what it was, which record, and the request details (passwords and
// tokens removed). Being automatic, new staff features are logged without
// anyone remembering to. Reading is GET /admin/audit (view_audit_logs).

const CHANGES = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const SECRET = /password|token|secret/i;
const MAX_DETAILS = 4000;

// What each change means, by method and route (ids written as :id). Anything
// not listed is still logged, under its method and route.
const ACTIONS = {
  "POST /admin/users": "Created an account",
  "PUT /admin/users/:id": "Edited an account",
  "PUT /admin/users/:id/activate": "Activated an account",
  "PUT /admin/users/:id/suspend": "Deactivated an account",
  "DELETE /admin/users/:id": "Deleted an account",
  "PUT /admin/users/:id/restore": "Restored an account",
  "POST /admin/roles": "Created a role",
  "PUT /admin/roles/:id": "Edited a role",
  "PUT /admin/roles/:id/permissions": "Changed a role's permissions",
  "PUT /admin/roles/:id/activate": "Activated a role",
  "PUT /admin/roles/:id/deactivate": "Deactivated a role",
  "DELETE /admin/roles/:id": "Deleted a role",
  "PUT /admin/roles/:id/restore": "Restored a role",
  "POST /admin/services": "Created a service",
  "PUT /admin/services/:id": "Edited a service",
  "PUT /admin/services/:id/activate": "Activated a service",
  "PUT /admin/services/:id/deactivate": "Deactivated a service",
  "DELETE /admin/services/:id": "Deleted a service",
  "PUT /admin/services/:id/restore": "Restored a service",
  "POST /admin/accident-types": "Created an accident type",
  "PUT /admin/accident-types/:id": "Edited an accident type",
  "PUT /admin/accident-types/:id/activate": "Showed an accident type to reporters",
  "PUT /admin/accident-types/:id/deactivate": "Hid an accident type from reporters",
  "DELETE /admin/accident-types/:id": "Deleted an accident type",
  "PUT /admin/accident-types/:id/restore": "Restored an accident type",
  "POST /admin/reports": "Logged a report from a call",
  "POST /admin/reports/:id/updates": "Added a note or reply on a report",
  "POST /admin/reports/:id/dispatches": "Sent a report to a service",
  "PUT /admin/reports/:id/dispatches/:id": "Updated a service's progress on a report",
  "PUT /admin/reports/:id/dispatches/:id/assign": "Assigned a report within a service",
  "POST /admin/reports/:id/escalate": "Escalated a report to the admins",
  "PUT /admin/reports/:id/review": "Confirmed, closed, rejected or reopened a report",
  "PUT /admin/reports/:id/details": "Changed a report's details",
};

/** Removes secrets, and keeps the details short. */
function clean(body) {
  if (!body || typeof body !== "object") return null;
  const out = {};
  for (const [key, value] of Object.entries(body)) out[key] = SECRET.test(key) ? "(hidden)" : value;
  const json = JSON.stringify(out);
  return json === "{}" ? null : json.length > MAX_DETAILS ? JSON.stringify({ truncated: json.slice(0, MAX_DETAILS) }) : json;
}

/** "/admin/reports/12/updates" → route "/admin/reports/:id/updates", target reports #12 */
function describe(method, url) {
  const parts = url.split("?")[0].split("/").filter(Boolean);
  const route = "/" + parts.map((p) => (/^\d+$/.test(p) ? ":id" : p)).join("/");
  const firstId = parts.findIndex((p) => /^\d+$/.test(p));
  const resource = firstId > 0 ? parts[firstId - 1] : parts[parts.length - 1];
  return {
    route,
    action: ACTIONS[`${method} ${route}`] ?? `${method} ${route}`,
    targetType: resource ?? null,
    targetId: firstId > 0 ? Number(parts[firstId]) : null,
  };
}

export function auditTrail(req, res, next) {
  if (!CHANGES.has(req.method)) return next();
  res.on("finish", () => {
    if (res.statusCode >= 400 || !req.user) return;
    const { route, action, targetType, targetId } = describe(req.method, req.originalUrl);
    pool
      .execute(
        "INSERT INTO audit_log (actor_id, method, route, action, target_type, target_id, details, ip_address) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        [req.user.id, req.method, route, action, targetType, targetId, clean(req.body), req.ip ?? null],
      )
      // a failed log line must never fail the change itself
      .catch((err) => console.error("audit:", err.message));
  });
  next();
}
