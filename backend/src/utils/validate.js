import { HttpError } from "./http.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^\+?[0-9]{7,15}$/;

export const USER_STATUSES = ["pending", "active", "suspended"];

export function parseId(value, label = "id") {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) throw new HttpError(400, `Invalid ${label}`);
  return id;
}

/** An array of distinct positive integer ids. */
export function parseIdList(value, label) {
  if (!Array.isArray(value)) throw new HttpError(400, `${label} must be an array of ids`);
  return [...new Set(value.map((v) => parseId(v, label)))];
}

export function parseEmail(value) {
  const email = String(value ?? "").trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 191) throw new HttpError(400, "A valid email is required");
  return email;
}

/** Returns null for an empty value when the phone is optional. */
export function parsePhone(value, { required = false } = {}) {
  const phone = String(value ?? "").replace(/[\s-]/g, "");
  if (!phone) {
    if (required) throw new HttpError(400, "Phone number is required");
    return null;
  }
  if (!PHONE_RE.test(phone)) throw new HttpError(400, "Phone number must be 7 to 15 digits, optionally starting with +");
  return phone;
}

export function parsePassword(value, label = "Password") {
  if (typeof value !== "string" || value.length < 8) {
    throw new HttpError(400, `${label} must be at least 8 characters`);
  }
  // bcrypt ignores everything after 72 bytes
  if (Buffer.byteLength(value) > 72) throw new HttpError(400, `${label} must be at most 72 bytes`);
  return value;
}

export function parseName(value, label = "Full name") {
  const name = String(value ?? "").trim();
  if (!name || name.length > 191) throw new HttpError(400, `${label} is required (at most 191 characters)`);
  return name;
}

/** Required text between `min` and `max` characters, trimmed. */
export function parseText(value, label, { min = 1, max }) {
  const text = String(value ?? "").trim();
  if (text.length < min) throw new HttpError(400, `${label} is required`);
  if (text.length > max) throw new HttpError(400, `${label} must be at most ${max} characters`);
  return text;
}

/** Trimmed text, or null when empty. */
export function parseOptionalText(value, label, max = 191) {
  const text = String(value ?? "").trim();
  if (!text) return null;
  if (text.length > max) throw new HttpError(400, `${label} must be at most ${max} characters`);
  return text;
}

/** One value of a fixed list; `fallback` when absent. */
export function oneOf(value, list, label, fallback) {
  if (value === undefined || value === null || value === "") return fallback;
  if (!list.includes(value)) throw new HttpError(400, `Invalid ${label}`);
  return value;
}

/** page and limit from the query string, within bounds. */
export function parsePaging(query, { defaultLimit = 20 } = {}) {
  return {
    page: Math.max(1, Number.parseInt(query.page, 10) || 1),
    limit: Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || defaultLimit)),
  };
}

/** A query-string search term, trimmed, or "". */
export function parseSearch(value) {
  return typeof value === "string" ? value.trim().slice(0, 100) : "";
}
