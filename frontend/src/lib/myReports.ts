// The reports sent from this phone, kept in this browser only so a reporter
// without an account can find them again. A convenience: losing it loses
// nothing (the reference and phone number find a report too).

export type SavedReport = { key: string; reference: string; typeName: string | null; typeIcon: string | null; createdAt: string };

const KEY = "roadalert:my-reports";

export function savedReports(): SavedReport[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((r) => typeof r?.key === "string" && typeof r?.reference === "string").slice(0, 20) : [];
  } catch {
    return [];
  }
}

export function rememberReport(report: SavedReport) {
  try {
    localStorage.setItem(KEY, JSON.stringify([report, ...savedReports().filter((r) => r.key !== report.key)].slice(0, 20)));
  } catch {
    /* private window or storage off: the link still works */
  }
}

export function forgetReport(key: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify(savedReports().filter((r) => r.key !== key)));
  } catch {
    /* nothing to do */
  }
}
