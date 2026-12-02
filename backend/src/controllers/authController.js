import bcrypt from "bcryptjs";
import { env, isProd } from "../config/env.js";
import { ROLE } from "../config/permissions.js";
import { pool } from "../db/pool.js";
import {
  countUsers,
  createUser,
  findCredentialsByEmail,
  findPasswordHash,
  findUserById,
  setUserRoles,
  touchLastLogin,
  updateUserFields,
} from "../db/users.js";
import { findRoleByName } from "../db/roles.js";
import { createSession, revokeSession, revokeUserSessions, sessionHours } from "../db/sessions.js";
import { AUTH_COOKIE, resolveAccess } from "../middleware/authMiddleware.js";
import { HttpError } from "../utils/http.js";
import { parseEmail, parseName, parsePassword, parsePhone } from "../utils/validate.js";

// Compared against when the email is unknown, so both cases take the same time
const DUMMY_HASH = bcrypt.hashSync("roadalert-unknown-user", 10);

function cookieOptions() {
  return { httpOnly: true, secure: isProd, sameSite: env.cookieSameSite, path: "/" };
}

async function openSession(req, res, userId) {
  const remember = req.body?.remember === true || req.body?.remember === "true";
  const token = await createSession(userId, { userAgent: req.headers["user-agent"], ip: req.ip, remember });
  res.cookie(AUTH_COOKIE, token, { ...cookieOptions(), maxAge: sessionHours(remember) * 60 * 60 * 1000 });
  return token;
}

function publicUser(user, access) {
  return {
    id: user.id,
    email: user.email,
    phone: user.phone ?? null,
    fullName: user.fullName,
    // the service a staff member works for (null: control room or reporter)
    serviceId: user.serviceId ?? null,
    serviceName: user.serviceName ?? null,
    roles: access.roles,
    permissions: access.permissions,
    tier: access.tier,
  };
}

// GET /auth/setup-status — tells the sign-up page whether it is creating the owner account
export async function setupStatus(req, res) {
  res.json({ needsSetup: (await countUsers()) === 0 });
}

// Held while the very first account is created, so two people signing up at
// the same moment on a fresh install cannot both become super admin.
const FIRST_ACCOUNT_LOCK = "roadalert:first-account";

/**
 * Creates a self-registered account and returns { userId, first }. The first
 * account ever created owns the installation: it becomes the super admin.
 * Everyone after that is a customer, active at once. Staff accounts are never
 * self-service: an admin creates them.
 */
async function createAccount({ email, phone, passwordHash, fullName }) {
  const mayBeFirst = (await countUsers()) === 0;
  const db = await pool.getConnection();
  let locked = false;

  try {
    if (mayBeFirst) {
      const [[row]] = await db.query("SELECT GET_LOCK(?, 5) AS acquired", [FIRST_ACCOUNT_LOCK]);
      if (!row.acquired) throw new HttpError(503, "Setup is in progress. Try again in a moment.");
      locked = true;
    }

    await db.beginTransaction();
    // Counted again under the lock: this is the read that decides
    const first = mayBeFirst && (await countUsers(db)) === 0;

    const roleName = first ? ROLE.SUPER_ADMIN : ROLE.REPORTER;
    const role = await findRoleByName(roleName);
    if (!role) throw new Error(`Role "${roleName}" is missing: the server syncs roles when it starts`);

    const userId = await createUser({ email, phone, passwordHash, fullName }, db);
    await setUserRoles(userId, [role.id], db);

    // Committed before the lock is released, so the next sign-up sees this account
    await db.commit();
    return { userId, first };
  } catch (err) {
    await db.rollback();
    throw err;
  } finally {
    if (locked) await db.query("SELECT RELEASE_LOCK(?)", [FIRST_ACCOUNT_LOCK]).catch(() => {});
    db.release();
  }
}

// POST /auth/register { email, password, fullName, phone? }
export async function register(req, res) {
  const email = parseEmail(req.body.email);
  const password = parsePassword(req.body.password);
  const fullName = parseName(req.body.fullName);
  const phone = parsePhone(req.body.phone);

  const passwordHash = await bcrypt.hash(password, 10);
  const { userId, first } = await createAccount({ email, phone, passwordHash, fullName });

  const token = await openSession(req, res, userId);
  const [user, access] = await Promise.all([findUserById(userId), resolveAccess(userId)]);

  res.status(201).json({
    message: first ? "Welcome. You are the super admin of RoadAlert." : "Your account is ready",
    token,
    user: publicUser(user, access),
  });
}

// POST /auth/login { email, password, remember? }
export async function login(req, res) {
  const email = String(req.body.email ?? "").trim().toLowerCase();
  const password = String(req.body.password ?? "");
  if (!email || !password) throw new HttpError(400, "Email and password are required");

  const credentials = await findCredentialsByEmail(email);
  const matches = await bcrypt.compare(password, credentials?.passwordHash ?? DUMMY_HASH);
  if (!credentials || !matches) throw new HttpError(401, "Invalid email or password");

  // Only revealed to someone who knows the password
  if (credentials.status !== "active") {
    throw new HttpError(
      403,
      credentials.status === "suspended"
        ? "This account has been deactivated. Contact an administrator."
        : "This account is waiting for approval by an administrator.",
    );
  }

  const token = await openSession(req, res, credentials.id);
  await touchLastLogin(credentials.id);
  const [user, access] = await Promise.all([findUserById(credentials.id), resolveAccess(credentials.id)]);

  res.json({ message: "Signed in", token, user: publicUser(user, access) });
}

// GET /auth/me — the frontend's source of truth for roles and permissions
export async function me(req, res) {
  res.json({ user: publicUser(req.user, req.user) });
}

// POST /auth/logout
export async function logout(req, res) {
  await revokeSession(req.user.sessionId);
  res.clearCookie(AUTH_COOKIE, cookieOptions());
  res.json({ message: "Signed out" });
}

// POST /auth/change-password { currentPassword, newPassword } — ends every other session of the user
export async function changePassword(req, res) {
  const currentPassword = String(req.body.currentPassword ?? "");
  const newPassword = parsePassword(req.body.newPassword, "New password");

  const currentHash = await findPasswordHash(req.user.id);
  if (!currentHash || !(await bcrypt.compare(currentPassword, currentHash))) {
    throw new HttpError(400, "Current password is incorrect");
  }

  await updateUserFields(req.user.id, { passwordHash: await bcrypt.hash(newPassword, 10) });
  await revokeUserSessions(req.user.id, { exceptSessionId: req.user.sessionId });

  res.json({ message: "Password changed. Your other sessions have been signed out." });
}

// PUT /auth/profile { fullName?, phone? }
export async function updateProfile(req, res) {
  const fields = {};
  if (req.body.fullName !== undefined) fields.fullName = parseName(req.body.fullName);
  if (req.body.phone !== undefined) fields.phone = parsePhone(req.body.phone);

  await updateUserFields(req.user.id, fields);

  const user = await findUserById(req.user.id);
  res.json({ message: "Profile saved", user: publicUser(user, req.user) });
}
