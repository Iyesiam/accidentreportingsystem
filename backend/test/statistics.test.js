// The statistics module: the numbers, the filters, the hotspots, who may see
// them, and the Excel and PDF files.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { ROLE } from "../src/config/permissions.js";
import { startSuite } from "./helpers.js";

const { api, userWithRole, starters, stop, pool, baseUrl } = await startSuite();
after(stop);

let ids;
let admin;
let medic;
const today = new Date().toISOString().slice(0, 10);
// Nyabugogo, and a point about 100 m away: one hotspot. Remera: elsewhere.
const NYABUGOGO = { latitude: -1.9397, longitude: 30.0456 };
const NEARBY = { latitude: -1.9405, longitude: 30.0458 };
const REMERA = { latitude: -1.9575, longitude: 30.1127 };

before(async () => {
  ids = await starters();
  admin = await userWithRole("controller", ROLE.ADMIN);
  medic = await userWithRole("medic", ROLE.AGENT, { serviceId: ids.service.medical });
  const send = (body) => api("POST", "/public/reports", { body: { typeId: ids.type.Collision, severity: "minor", ...body } });
  await send({ ...NYABUGOGO, typeId: ids.type.Motorcycle, severity: "severe", injuredCount: 1, place: "Nyabugogo bus park" });
  await send({ ...NEARBY, typeId: ids.type.Motorcycle, severity: "fatal", injuredCount: 2, place: "Nyabugogo market" });
  await send({ ...REMERA, vehiclesCount: 2, place: "KG 11 Ave" });
  // a fourth, rejected as false: counted as a report, never as a hotspot
  const res = await send({ ...NYABUGOGO, place: "prank" });
  const [[row]] = await pool.query("SELECT id FROM reports WHERE reference = ?", [res.body.report.reference]);
  await api("PUT", `/admin/reports/${row.id}/review`, { token: admin.token, body: { action: "reject", comment: "Nobody there" } });
  // the ambulance answers the fatal one
  const [[fatal]] = await pool.query("SELECT id FROM reports WHERE severity = 'fatal'");
  await api("PUT", `/admin/reports/${fatal.id}/dispatches/${ids.service.medical}`, { token: medic.token, body: { status: "en_route" } });
});

test("the period's numbers: reports, serious, people hurt, rejected, response", async () => {
  const res = await api("GET", `/admin/statistics?from=${today}&to=${today}`, { token: admin.token });
  assert.equal(res.status, 200);
  const { kpis, period } = res.body;
  assert.equal(period.days, 1);
  assert.equal(kpis.reports, 4);
  assert.equal(kpis.serious, 2);
  assert.equal(kpis.fatal, 1);
  assert.equal(kpis.injured, 3);
  assert.equal(kpis.rejected, 1);
  assert.equal(typeof kpis.firstResponseMinutes, "number");
  // one of the three real reports was answered, at once
  assert.equal(kpis.answeredIn10Percent, 33);
  assert.equal(res.body.byDay.length, 1);
  assert.equal(res.body.byDay[0].reports, 4);
  // the week grid has the three real ones
  assert.equal(res.body.byWeekHour.flat().reduce((a, b) => a + b, 0), 3);
  const motorcycle = res.body.byType.find((t) => t.name === "Motorcycle");
  assert.deepEqual([motorcycle.reports, motorcycle.serious, motorcycle.injured], [2, 2, 3]);
  const ambulance = res.body.byService.find((s) => s.kind === "medical");
  assert.equal(ambulance.sent, 2);
  assert.equal(ambulance.working, 2);
  assert.equal(typeof ambulance.toAcknowledgeMinutes, "number");
});

test("hotspots: reports close together make one; a rejected report never counts", async () => {
  const res = await api("GET", `/admin/statistics?from=${today}&to=${today}`, { token: admin.token });
  assert.equal(res.body.hotspots.length, 1);
  const [spot] = res.body.hotspots;
  assert.equal(spot.reports, 2);
  assert.equal(spot.serious, 2);
  assert.equal(spot.fatal, 1);
  assert.ok(Math.abs(spot.latitude - NYABUGOGO.latitude) < 0.01);
  assert.equal(res.body.points.length, 3);
});

test("filters narrow everything and are said in words", async () => {
  const res = await api("GET", `/admin/statistics?from=${today}&to=${today}&severity=serious&typeId=${ids.type.Motorcycle}`, { token: admin.token });
  assert.equal(res.body.kpis.reports, 2);
  assert.deepEqual(res.body.filters, ["Type: Motorcycle", "Badly hurt or worse"]);
  const bad = await api("GET", `/admin/statistics?from=${today}&to=2020-01-01`, { token: admin.token });
  assert.equal(bad.status, 400);
  const long = await api("GET", "/admin/statistics?from=2020-01-01&to=2022-01-01", { token: admin.token });
  assert.equal(long.status, 400);
});

test("statistics are for the control room only", async () => {
  const res = await api("GET", "/admin/statistics", { token: medic.token });
  assert.equal(res.status, 403);
});

test("the Excel file opens, with every report and the hotspots", async () => {
  const res = await fetch(`${baseUrl}/admin/statistics/export.xlsx?from=${today}&to=${today}`, { headers: { Authorization: `Bearer ${admin.token}` } });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-disposition"), /RoadAlert-Accidents-.*\.xlsx/);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(Buffer.from(await res.arrayBuffer()));
  assert.deepEqual(
    book.worksheets.map((s) => s.name),
    ["Summary", "Reports", "Hotspots", "By type", "By service", "When", "By day"],
  );
  assert.equal(book.getWorksheet("Reports").rowCount, 5);
  assert.equal(book.getWorksheet("Hotspots").rowCount, 2);
});

test("the PDF is a PDF", async () => {
  const res = await fetch(`${baseUrl}/admin/statistics/export.pdf?from=${today}&to=${today}`, { headers: { Authorization: `Bearer ${admin.token}` } });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "application/pdf");
  const bytes = Buffer.from(await res.arrayBuffer());
  assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
});
