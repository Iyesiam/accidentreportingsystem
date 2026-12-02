import { SEVERITY, STATUS, WEEKDAYS } from "../exports/excel.js";
import { C, chip, contentWidth, drawHead, ensureSpace, eyebrow, formatDate, formatShortDateTime, newDocument, panel, pdfBuffer } from "./kit.js";

// The accident statistics as a PDF: the period and filters, the headline
// numbers in panels, reports per day, when in the week they happen, the
// hotspots, the breakdowns as tables, and the reports themselves. Quiet: one
// accent, thin rules, rounded panels, numbers right-aligned.

const SEVERITY_TONE = {
  fatal: [C.danger, C.dangerSoft],
  severe: [C.danger, C.dangerSoft],
  moderate: [C.warning, C.warningSoft],
  minor: [C.success, C.successSoft],
};

/** "8 min", "2 h 5 min" or "–" */
function mins(value) {
  if (value === null || value === undefined) return "–";
  if (value < 60) return `${value} min`;
  return `${Math.floor(value / 60)} h${value % 60 ? ` ${value % 60} min` : ""}`;
}

/** Text on exactly one line in a box: anything longer ends in "…". */
function oneLine(doc, text, x, y, { width, size, align = "left", font = "regular", color = C.ink, spacing = 0 }) {
  doc.font(font).fontSize(size).fillColor(color).text(String(text), x, y, { width, align, height: size * 1.25, ellipsis: true, lineBreak: false, characterSpacing: spacing });
}

function sectionTitle(doc, label, title, hint) {
  ensureSpace(doc, 90);
  doc.moveDown(0.6);
  eyebrow(doc, label);
  doc.font("semibold").fontSize(15).fillColor(C.ink).text(title);
  if (hint) doc.font("regular").fontSize(9).fillColor(C.muted).text(hint, { width: contentWidth(doc) });
  doc.moveDown(0.8);
}

/** The headline numbers: a grid of panels, label above value above note. */
function kpiGrid(doc, items) {
  const left = doc.page.margins.left;
  const width = contentWidth(doc);
  const cols = 4;
  const gap = 10;
  const w = (width - gap * (cols - 1)) / cols;
  const h = 70;
  ensureSpace(doc, Math.ceil(items.length / cols) * (h + gap));
  const top = doc.y;
  items.forEach((item, i) => {
    const x = left + (i % cols) * (w + gap);
    const y = top + Math.floor(i / cols) * (h + gap);
    const lead = i === 0;
    panel(doc, { x, y, width: w, height: h, fill: lead ? C.ink : C.subtle, stroke: lead ? C.ink : C.subtle });
    oneLine(doc, item.label, x + 12, y + 10, { width: w - 24, size: 8, font: "medium", color: lead ? "#cfcdc7" : C.muted });
    oneLine(doc, item.value, x + 12, y + 24, { width: w - 24, size: 20, font: "semibold", color: lead ? "#ffffff" : C.ink });
    oneLine(doc, item.note, x + 12, y + 51, { width: w - 24, size: 7.5, color: lead ? "#cfcdc7" : C.muted });
  });
  doc.x = left;
  doc.y = top + Math.ceil(items.length / cols) * (h + gap) + 4;
}

/** Reports per day as columns, the serious ones as the red part of each column. Says so in words when empty. */
function dailyChart(doc, byDay) {
  const left = doc.page.margins.left;
  const width = contentWidth(doc);
  const height = 150;
  ensureSpace(doc, height + 40);
  const top = doc.y;
  panel(doc, { x: left, y: top, width, height: height + 26 });
  if (byDay.every((d) => d.reports === 0)) {
    doc.font("regular").fontSize(10).fillColor(C.muted).text("No accidents were reported in this period.", left, top + height / 2, { width, align: "center" });
    doc.x = left;
    doc.y = top + height + 40;
    return;
  }
  const max = Math.max(1, ...byDay.map((d) => d.reports));
  const plotLeft = left + 34;
  const plotWidth = width - 50;
  const plotTop = top + 16;
  const plotHeight = height - 30;
  const step = plotWidth / byDay.length;
  const barW = Math.max(1.5, Math.min(18, step * 0.62));
  [0, 0.5, 1].forEach((t) => {
    const y = plotTop + plotHeight - plotHeight * t;
    doc.moveTo(plotLeft, y).lineTo(plotLeft + plotWidth, y).lineWidth(0.4).strokeColor(C.line).stroke();
    doc.font("regular").fontSize(7).fillColor(C.muted).text(String(Math.round(max * t)), left + 6, y - 3.5, { width: 24, align: "right", lineBreak: false });
  });
  byDay.forEach((d, i) => {
    const cx = plotLeft + step * i + step / 2;
    const h = (d.reports / max) * plotHeight;
    const hs = (d.serious / max) * plotHeight;
    if (h > 0) doc.save().roundedRect(cx - barW / 2, plotTop + plotHeight - h, barW, h, Math.min(3, barW / 2)).fill(C.brand).restore();
    if (hs > 0) doc.save().rect(cx - barW / 2, plotTop + plotHeight - hs, barW, hs).fill(C.danger).restore();
  });
  const labels = byDay.length <= 8 ? byDay.map((_, i) => i) : [0, Math.floor(byDay.length / 2), byDay.length - 1];
  labels.forEach((i) => {
    const cx = plotLeft + step * i + step / 2;
    const label = new Date(`${byDay[i].day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
    doc.font("regular").fontSize(7).fillColor(C.muted).text(label, cx - 30, plotTop + plotHeight + 6, { width: 60, align: "center", lineBreak: false });
  });
  const ly = top + height + 10;
  doc.save().roundedRect(left + 14, ly, 8, 8, 2).fill(C.brand).restore();
  doc.font("regular").fontSize(8).fillColor(C.ink2).text("Reports", left + 26, ly, { lineBreak: false });
  doc.save().roundedRect(left + 74, ly, 8, 8, 2).fill(C.danger).restore();
  doc.text("Of them serious", left + 86, ly, { lineBreak: false });
  doc.x = left;
  doc.y = top + height + 40;
}

/** Weekday × hour of the day: the darker the cell, the more accidents. */
function weekHourGrid(doc, grid) {
  const left = doc.page.margins.left;
  const width = contentWidth(doc);
  const labelW = 62;
  const cell = (width - labelW - 8) / 24;
  const h = 15;
  ensureSpace(doc, 7 * h + 40);
  const top = doc.y;
  const max = Math.max(0, ...grid.flat());
  if (max === 0) {
    doc.font("regular").fontSize(10).fillColor(C.muted).text("No accidents to place in the week.", left, top + 10);
    doc.moveDown(1.5);
    return;
  }
  grid.forEach((hours, d) => {
    const y = top + d * (h + 2);
    oneLine(doc, WEEKDAYS[d], left, y + 3.5, { width: labelW - 6, size: 8, font: "medium", color: C.ink2 });
    hours.forEach((v, hr) => {
      const x = left + labelW + hr * cell;
      if (v === 0) doc.save().roundedRect(x + 0.5, y, cell - 1, h, 2.5).fill(C.subtle).restore();
      else doc.save().roundedRect(x + 0.5, y, cell - 1, h, 2.5).fillOpacity(0.2 + 0.8 * (v / max)).fill(C.brand).restore();
    });
  });
  const ay = top + 7 * (h + 2) + 3;
  [0, 6, 12, 18, 23].forEach((hr) => {
    doc.font("regular").fontSize(7).fillColor(C.muted).text(`${String(hr).padStart(2, "0")}h`, left + labelW + hr * cell - 6, ay, { width: cell + 12, align: "center", lineBreak: false });
  });
  doc.x = left;
  doc.y = ay + 18;
}

/**
 * A table: columns [{ header, width (share), align, value(row), render? }].
 * The header row is tinted and repeats when the table runs onto a new page.
 */
function table(doc, columns, rows, { empty = "Nothing to show.", rowHeight = 22, fontSize = 8.5 } = {}) {
  const left = doc.page.margins.left;
  const width = contentWidth(doc);
  const total = columns.reduce((s, c) => s + c.width, 0);
  const widths = columns.map((c) => (c.width / total) * width);
  const header = () => {
    const y = doc.y;
    doc.save().roundedRect(left, y, width, 20, 6).fill(C.subtle).restore();
    let x = left;
    columns.forEach((c, i) => {
      oneLine(doc, c.header.toUpperCase(), x + 8, y + 6.5, { width: widths[i] - 16, size: 7.5, font: "semibold", color: C.muted, align: c.align ?? "left", spacing: 0.4 });
      x += widths[i];
    });
    doc.y = y + 24;
  };
  ensureSpace(doc, 20 + rowHeight * Math.min(rows.length || 1, 3));
  header();
  if (rows.length === 0) {
    doc.font("regular").fontSize(9).fillColor(C.muted).text(empty, left + 8, doc.y + 4);
    doc.moveDown(1);
    return;
  }
  rows.forEach((row, r) => {
    if (ensureSpace(doc, rowHeight)) header();
    const y = doc.y;
    let x = left;
    columns.forEach((c, i) => {
      if (c.render) c.render(doc, row, { x: x + 8, y, width: widths[i] - 16, height: rowHeight });
      else
        oneLine(doc, c.value(row) ?? "", x + 8, y + (rowHeight - fontSize) / 2 - 1, {
          width: widths[i] - 16,
          size: fontSize,
          font: c.bold ? "medium" : "regular",
          color: c.muted ? C.muted : C.ink,
          align: c.align ?? "left",
        });
      x += widths[i];
    });
    if (r < rows.length - 1) doc.moveTo(left + 8, y + rowHeight).lineTo(left + width - 8, y + rowHeight).lineWidth(0.4).strokeColor(C.line).stroke();
    doc.y = y + rowHeight;
  });
  doc.x = left;
  doc.moveDown(0.6);
}

/** stats: from db/statistics.js; filters: the words for what was chosen. */
export async function statisticsPdf(stats, { filters = [], generatedBy }) {
  const { period, kpis } = stats;
  const range = `${formatDate(period.from)} – ${formatDate(period.to)}`;
  const doc = newDocument({ title: `Road accidents · ${range}`, footer: `RoadAlert · Road accidents · ${range}` });
  drawHead(doc, { right: `Generated ${formatShortDateTime(new Date())} UTC`, line: generatedBy ? `Prepared for ${generatedBy}` : undefined });
  const left = doc.page.margins.left;
  const width = contentWidth(doc);

  eyebrow(doc, "Road accidents");
  doc.font("semibold").fontSize(26).fillColor(C.ink).text(range, left, doc.y, { width });
  doc.font("regular").fontSize(10).fillColor(C.muted).text(`${period.days} day${period.days === 1 ? "" : "s"} · accidents reported in the period, in local time`, left, doc.y + 2);
  doc.moveDown(0.8);
  let cx = left;
  (filters.length ? filters : ["All reports"]).forEach((f) => {
    cx += chip(doc, f, { x: cx, y: doc.y, color: C.ink2, fill: C.subtle }) + 6;
  });
  doc.y += 30;

  kpiGrid(doc, [
    { label: "Reports", value: kpis.reports, note: `${kpis.loggedByStaff} logged from calls` },
    { label: "Serious", value: kpis.serious, note: `${kpis.fatal} possible death${kpis.fatal === 1 ? "" : "s"}` },
    { label: "People hurt", value: kpis.injured, note: "From the reports" },
    { label: "Still in progress", value: kpis.stillOpen, note: "Not cleared yet" },
    { label: "First answer", value: mins(kpis.firstResponseMinutes), note: "Average, from the report" },
    { label: "Time to clear", value: mins(kpis.toClearMinutes), note: "Average, from the report" },
    { label: "Answered in 10 min", value: kpis.answeredIn10Percent === null ? "–" : `${kpis.answeredIn10Percent}%`, note: "Of the real reports" },
    { label: "Rejected", value: kpis.rejected, note: `${kpis.duplicates} duplicate${kpis.duplicates === 1 ? "" : "s"}, the rest false` },
  ]);

  sectionTitle(doc, "Volume", "Accidents, day by day");
  dailyChart(doc, stats.byDay);

  // the heading and its grid on the same page
  ensureSpace(doc, 7 * 17 + 140);
  sectionTitle(doc, "When", "Days and hours with the most accidents", "Reports by weekday and hour of the day, local time. The darker, the more.");
  weekHourGrid(doc, stats.byWeekHour);

  sectionTitle(doc, "Where", "Hotspots", "Places with two or more reports within about 300 m of each other, worst first.");
  table(
    doc,
    [
      { header: "Place", width: 5, value: (h) => h.place ?? "Not named", bold: true },
      { header: "Reports", width: 1.3, align: "right", value: (h) => h.reports },
      { header: "Serious", width: 1.3, align: "right", value: (h) => h.serious },
      { header: "Hurt", width: 1.1, align: "right", value: (h) => h.injured },
      { header: "Coordinates", width: 2.4, align: "right", value: (h) => `${h.latitude.toFixed(4)}, ${h.longitude.toFixed(4)}`, muted: true },
    ],
    stats.hotspots,
    { empty: "No place had more than one report in this period." },
  );

  sectionTitle(doc, "What", "By type of accident");
  table(
    doc,
    [
      { header: "Type", width: 5, value: (t) => t.name, bold: true },
      { header: "Reports", width: 1.5, align: "right", value: (t) => t.reports },
      { header: "Serious", width: 1.5, align: "right", value: (t) => t.serious },
      { header: "People hurt", width: 1.8, align: "right", value: (t) => t.injured },
    ],
    stats.byType,
    { empty: "No accidents in this period." },
  );

  sectionTitle(doc, "Response", "By service", "Average minutes from being alerted to answering, and to arriving at the scene.");
  table(
    doc,
    [
      { header: "Service", width: 3.6, value: (s) => s.name, bold: true },
      { header: "Sent", width: 1, align: "right", value: (s) => s.sent },
      { header: "Done", width: 1, align: "right", value: (s) => s.completed },
      { header: "Declined", width: 1.3, align: "right", value: (s) => s.declined },
      { header: "To answer", width: 1.6, align: "right", value: (s) => mins(s.toAcknowledgeMinutes) },
      { header: "To arrive", width: 1.6, align: "right", value: (s) => mins(s.toArriveMinutes) },
    ],
    stats.byService,
    { empty: "No service was alerted in this period." },
  );

  doc.addPage();
  eyebrow(doc, "Reports");
  doc.font("semibold").fontSize(15).fillColor(C.ink).text(`The ${stats.reports.length} report${stats.reports.length === 1 ? "" : "s"} in the period`);
  if (stats.truncated) doc.font("regular").fontSize(9).fillColor(C.warning).text("Only the newest 2,000 are listed; narrow the period or the filters to see the rest.");
  doc.moveDown(0.8);
  table(
    doc,
    [
      { header: "Ref.", width: 1.8, value: (r) => r.reference, muted: true },
      { header: "Type", width: 2.5, value: (r) => r.typeName ?? "No type", bold: true },
      { header: "Place", width: 3.1, value: (r) => r.place ?? `${r.latitude.toFixed(4)}, ${r.longitude.toFixed(4)}` },
      {
        header: "Hurt",
        width: 2.8,
        render: (d, r, box) => {
          const [color, fill] = SEVERITY_TONE[r.severity];
          chip(d, SEVERITY[r.severity], { x: box.x, y: box.y + 3, color, fill });
        },
      },
      { header: "Status", width: 1.6, value: (r) => STATUS[r.status] },
      { header: "Reported", width: 1.8, align: "right", value: (r) => formatShortDateTime(r.createdAt).split(",")[0], muted: true },
    ],
    stats.reports,
    { empty: "No accidents were reported in this period.", rowHeight: 22, fontSize: 8 },
  );

  return pdfBuffer(doc);
}
