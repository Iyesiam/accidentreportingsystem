import { findType } from "../db/accidentTypes.js";
import { SEVERITIES } from "../db/reports.js";
import { HttpError } from "../utils/http.js";
import { oneOf, parseId, parseOptionalText, parsePhone } from "../utils/validate.js";

// What a new report says, checked the same way whether a passer-by sends it
// from a phone or a dispatcher types it in from a phone call.

function count(value, label) {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > 500) throw new HttpError(400, `${label} must be a whole number from 0 to 500`);
  return n;
}

function coordinate(value, label, limit) {
  const n = typeof value === "string" ? Number(value.trim()) : value;
  if (typeof n !== "number" || !Number.isFinite(n) || Math.abs(n) > limit) throw new HttpError(400, `Where it happened is missing (${label}). Allow location or drop the pin on the map.`);
  return Math.round(n * 1e6) / 1e6;
}

/** When it happened: up to 7 days back, never in the future; now when not given. */
function when(value) {
  if (value === undefined || value === null || value === "") return new Date();
  const date = new Date(value);
  const now = Date.now();
  if (Number.isNaN(date.getTime()) || date.getTime() > now + 10 * 60_000 || date.getTime() < now - 7 * 24 * 3600_000) {
    throw new HttpError(400, "When it happened must be within the last 7 days");
  }
  return date;
}

export async function parseReportInput(body) {
  const typeId = parseId(body.typeId, "accident type");
  const type = await findType(typeId);
  if (!type || !type.isActive) throw new HttpError(400, "Choose what happened from the list");
  const severity = oneOf(body.severity, SEVERITIES, "severity", null);
  if (!severity) throw new HttpError(400, "Say whether anyone is hurt");
  return {
    typeId,
    severity,
    injuredCount: count(body.injuredCount, "People hurt"),
    vehiclesCount: count(body.vehiclesCount, "Vehicles"),
    peopleTrapped: body.peopleTrapped === true,
    onFire: body.onFire === true,
    blockingRoad: body.blockingRoad === true,
    latitude: coordinate(body.latitude, "latitude", 90),
    longitude: coordinate(body.longitude, "longitude", 180),
    accuracy: body.accuracy === undefined || body.accuracy === null || body.accuracy === "" ? null : Math.min(Math.max(Math.round(Number(body.accuracy)) || 0, 0), 100_000),
    place: parseOptionalText(body.place, "The place", 255),
    description: parseOptionalText(body.description, "What you saw", 2000),
    occurredAt: when(body.occurredAt),
    contactName: parseOptionalText(body.name, "Your name", 191),
    contactPhone: parsePhone(body.phone),
  };
}

/** Optional counts and flags for editing a report's details (only those present). */
export async function parseDetails(body) {
  const fields = {};
  if (body.typeId !== undefined) {
    const type = await findType(parseId(body.typeId, "accident type"));
    if (!type) throw new HttpError(400, "That accident type does not exist");
    fields.typeId = type.id;
  }
  if (body.severity !== undefined) fields.severity = oneOf(body.severity, SEVERITIES, "severity");
  if (body.injuredCount !== undefined) fields.injuredCount = count(body.injuredCount, "People hurt");
  if (body.vehiclesCount !== undefined) fields.vehiclesCount = count(body.vehiclesCount, "Vehicles");
  for (const flag of ["peopleTrapped", "onFire", "blockingRoad"]) if (body[flag] !== undefined) fields[flag] = body[flag] === true;
  if (body.place !== undefined) fields.place = parseOptionalText(body.place, "The place", 255);
  if (body.latitude !== undefined || body.longitude !== undefined) {
    fields.latitude = coordinate(body.latitude, "latitude", 90);
    fields.longitude = coordinate(body.longitude, "longitude", 180);
  }
  return fields;
}
