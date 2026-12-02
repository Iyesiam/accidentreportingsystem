"use client";

import { useRecordActions } from "@/components/setup/useRecordActions";
import type { Service } from "@/lib/staffReports";

const working = (s: Service) => (s.activeCount === 1 ? "the 1 report it is working" : `the ${s.activeCount} reports it is working`);

/** Activate, deactivate, delete and restore a service, each confirmed first. */
export function useServiceActions(onChanged: () => void) {
  return useRecordActions<Service>(
    "/admin/services",
    {
      activate: () => "New reports can be sent to it again.",
      deactivate: (s) => `No new reports are sent to it${s.activeCount ? `; it keeps ${working(s)}` : ""}. Its staff can still sign in.`,
      remove: (s) =>
        s.activeCount
          ? `It is still working ${s.activeCount} report${s.activeCount === 1 ? "" : "s"}: finish or reroute them first, or this will be refused.`
          : "It leaves the list and gets no reports. Its history stays. You can restore it from the Deleted filter.",
    },
    onChanged,
  );
}
