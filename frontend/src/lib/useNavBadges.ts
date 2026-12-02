"use client";

import { useCallback, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { api } from "./api";
import { P } from "./permissions";
import type { ReportSummary } from "./staffReports";
import { usePolling } from "./usePolling";

/**
 * Counts shown next to menu items, by page. The control room: reports in its
 * queue. Service staff: reports their service was alerted to and nobody has
 * answered yet. Refreshed every 30 seconds.
 */
export function useNavBadges(): Record<string, number> {
  const { can } = useAuth();
  const [badges, setBadges] = useState<Record<string, number>>({});
  const admin = can(P.MANAGE_REPORTS);
  const staff = admin || can(P.WORK_REPORTS);

  const load = useCallback(async () => {
    try {
      const { summary } = await api<{ summary: ReportSummary }>("/admin/reports/summary");
      setBadges({ "/reports": admin ? summary.adminQueue : summary.waitingForUs });
    } catch {
      // a badge is a hint: a missed refresh keeps the last one
    }
  }, [admin]);
  usePolling(load, 30_000, staff);

  return badges;
}
