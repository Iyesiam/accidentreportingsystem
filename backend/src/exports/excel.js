import ExcelJS from "exceljs";

// The accident statistics as an Excel workbook: a summary sheet, then one
// sheet per breakdown and one with every report, each with a styled header
// row that stays in view, filters on, and real numbers and dates (sortable).

const INK = "FF171614";
const BRAND = "FFE5480F";
const SUBTLE = "FFF4F4F1";
const MUTED = "FF6F6D67";
export const SEVERITY = { fatal: "Possible death", severe: "Badly hurt", moderate: "Someone hurt", minor: "No one hurt" };
export const STATUS = { received: "Received", verified: "Confirmed", responding: "Responding", on_scene: "On scene", cleared: "Cleared", closed: "Closed", rejected: "Rejected" };
export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/** A sheet of rows: columns [{ header, key, width, numFmt }]. */
function dataSheet(book, name, columns, rows) {
  const sheet = book.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = columns.map((c) => ({ header: c.header, key: c.key, width: c.width ?? 16, style: c.numFmt ? { numFmt: c.numFmt } : {} }));
  const head = sheet.getRow(1);
  head.font = { bold: true, color: { argb: "FFFFFFFF" }, name: "Calibri", size: 11 };
  head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: INK } };
  head.alignment = { vertical: "middle" };
  head.height = 22;
  rows.forEach((row) => sheet.addRow(row));
  sheet.eachRow((r, i) => {
    if (i > 1 && i % 2 === 0) r.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SUBTLE } };
  });
  if (rows.length) sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  return sheet;
}

const asDate = (v) => (v ? new Date(v) : null);
const dash = (v) => (v === null || v === undefined ? "–" : v);

export async function statisticsWorkbook(stats, { filters = [], generatedBy }) {
  const book = new ExcelJS.Workbook();
  book.creator = "RoadAlert";
  book.created = new Date();
  const { period, kpis } = stats;

  // Summary
  const s = book.addWorksheet("Summary", { views: [{ showGridLines: false }] });
  s.columns = [{ width: 36 }, { width: 18 }, { width: 50 }];
  s.addRow(["RoadAlert · Road accidents"]).font = { bold: true, size: 18, color: { argb: INK } };
  s.addRow([`${period.from} to ${period.to} (${period.days} days, local time)`]).font = { size: 12, color: { argb: MUTED } };
  s.addRow([`Filters: ${filters.length ? filters.join(" · ") : "all reports"}`]).font = { color: { argb: MUTED } };
  s.addRow([`Generated ${new Date().toISOString().replace("T", " ").slice(0, 16)} UTC${generatedBy ? ` for ${generatedBy}` : ""}`]).font = { color: { argb: MUTED } };
  s.addRow([]);
  const head = s.addRow(["Measure", "Value", "What it counts"]);
  head.font = { bold: true, color: { argb: "FFFFFFFF" } };
  head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: INK } };
  const lines = [
    ["Reports", kpis.reports, "Reported in the period"],
    ["Serious", kpis.serious, "Someone badly hurt or worse"],
    ["Possible deaths", kpis.fatal, "As reported; not confirmed figures"],
    ["People hurt", kpis.injured, "Added up from the reports"],
    ["Still in progress", kpis.stillOpen, "Not cleared yet"],
    ["Rejected", kpis.rejected, `False reports, and ${kpis.duplicates} duplicate${kpis.duplicates === 1 ? "" : "s"}`],
    ["Logged by staff", kpis.loggedByStaff, "From phone calls"],
    ["Average first answer (minutes)", dash(kpis.firstResponseMinutes), "Report sent to a service's first answer"],
    ["Average time to clear (minutes)", dash(kpis.toClearMinutes), "Report sent to scene cleared"],
    ["Answered within 10 minutes (%)", dash(kpis.answeredIn10Percent), "Of the reports not rejected"],
  ];
  lines.forEach((l, i) => {
    const row = s.addRow(l);
    row.getCell(2).font = { bold: true, color: { argb: i === 0 ? BRAND : INK } };
    row.getCell(3).font = { color: { argb: MUTED } };
    if (i % 2) row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SUBTLE } };
  });
  s.addRow([]);
  s.addRow(["How badly hurt", "Reports"]).font = { bold: true };
  stats.bySeverity.forEach((x) => s.addRow([SEVERITY[x.severity], x.reports]));
  s.addRow([]);
  s.addRow(["Where they stand now", "Reports"]).font = { bold: true };
  stats.byStatus.forEach((x) => s.addRow([STATUS[x.status], x.reports]));

  dataSheet(
    book,
    "Reports",
    [
      { header: "Reference", key: "reference", width: 13 },
      { header: "Type", key: "typeName", width: 22 },
      { header: "How badly hurt", key: "severity", width: 16 },
      { header: "People hurt", key: "injuredCount", width: 11 },
      { header: "Vehicles", key: "vehiclesCount", width: 9 },
      { header: "Trapped", key: "peopleTrapped", width: 9 },
      { header: "Fire", key: "onFire", width: 7 },
      { header: "Road blocked", key: "blockingRoad", width: 12 },
      { header: "Status", key: "status", width: 12 },
      { header: "Place", key: "place", width: 40 },
      { header: "Latitude", key: "latitude", width: 11, numFmt: "0.000000" },
      { header: "Longitude", key: "longitude", width: 11, numFmt: "0.000000" },
      { header: "Services", key: "services", width: 32 },
      { header: "Source", key: "source", width: 12 },
      { header: "Reported (UTC)", key: "createdAt", width: 18, numFmt: "yyyy-mm-dd hh:mm" },
      { header: "First answer (UTC)", key: "firstResponseAt", width: 18, numFmt: "yyyy-mm-dd hh:mm" },
      { header: "Cleared (UTC)", key: "clearedAt", width: 18, numFmt: "yyyy-mm-dd hh:mm" },
    ],
    stats.reports.map((r) => ({
      ...r,
      typeName: r.typeName ?? "No type",
      severity: SEVERITY[r.severity],
      status: STATUS[r.status],
      peopleTrapped: r.peopleTrapped ? "Yes" : "",
      onFire: r.onFire ? "Yes" : "",
      blockingRoad: r.blockingRoad ? "Yes" : "",
      services: r.services ?? "None",
      source: r.source === "staff" ? "Phone call" : "Public",
      createdAt: asDate(r.createdAt),
      firstResponseAt: asDate(r.firstResponseAt),
      clearedAt: asDate(r.clearedAt),
    })),
  );

  dataSheet(
    book,
    "Hotspots",
    [
      { header: "Place", key: "place", width: 40 },
      { header: "Reports", key: "reports", width: 9 },
      { header: "Serious", key: "serious", width: 9 },
      { header: "Possible deaths", key: "fatal", width: 15 },
      { header: "People hurt", key: "injured", width: 11 },
      { header: "Latitude", key: "latitude", width: 11, numFmt: "0.0000" },
      { header: "Longitude", key: "longitude", width: 11, numFmt: "0.0000" },
      { header: "Latest (UTC)", key: "lastAt", width: 18, numFmt: "yyyy-mm-dd hh:mm" },
    ],
    stats.hotspots.map((h) => ({ ...h, place: h.place ?? "Not named", lastAt: asDate(h.lastAt) })),
  );

  dataSheet(
    book,
    "By type",
    [
      { header: "Type", key: "name", width: 26 },
      { header: "Reports", key: "reports", width: 9 },
      { header: "Serious", key: "serious", width: 9 },
      { header: "People hurt", key: "injured", width: 11 },
    ],
    stats.byType,
  );

  dataSheet(
    book,
    "By service",
    [
      { header: "Service", key: "name", width: 24 },
      { header: "Sent", key: "sent", width: 8 },
      { header: "Done", key: "completed", width: 8 },
      { header: "Declined", key: "declined", width: 9 },
      { header: "Still working", key: "working", width: 12 },
      { header: "Avg. minutes to answer", key: "toAcknowledgeMinutes", width: 21 },
      { header: "Avg. minutes to arrive", key: "toArriveMinutes", width: 21 },
      { header: "Avg. minutes on scene", key: "onSceneMinutes", width: 21 },
    ],
    stats.byService,
  );

  // weekday × hour, local time
  const when = dataSheet(
    book,
    "When",
    [{ header: "Day", key: "day", width: 12 }, ...Array.from({ length: 24 }, (_, h) => ({ header: `${String(h).padStart(2, "0")}h`, key: `h${h}`, width: 5 })), { header: "Total", key: "total", width: 8 }],
    stats.byWeekHour.map((hours, i) => ({ day: WEEKDAYS[i], ...Object.fromEntries(hours.map((v, h) => [`h${h}`, v])), total: hours.reduce((a, b) => a + b, 0) })),
  );
  when.getColumn("total").font = { bold: true };

  dataSheet(
    book,
    "By day",
    [
      { header: "Day", key: "day", width: 13, numFmt: "yyyy-mm-dd" },
      { header: "Reports", key: "reports", width: 10 },
      { header: "Serious", key: "serious", width: 10 },
    ],
    stats.byDay.map((d) => ({ ...d, day: new Date(`${d.day}T00:00:00Z`) })),
  );

  return Buffer.from(await book.xlsx.writeBuffer());
}
