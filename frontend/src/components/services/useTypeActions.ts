"use client";

import { useRecordActions } from "@/components/setup/useRecordActions";
import type { AccidentTypeRow } from "@/lib/staffReports";

const reports = (t: AccidentTypeRow) => (t.reportCount === 1 ? "its 1 report keeps it" : `its ${t.reportCount} reports keep it`);

/** Activate, deactivate, delete and restore an accident type, each confirmed first. */
export function useTypeActions(onChanged: () => void) {
  return useRecordActions<AccidentTypeRow>(
    "/admin/accident-types",
    {
      activate: () => "Reporters see its button again.",
      deactivate: (t) => `Reporters stop seeing its button; ${reports(t)}.`,
      remove: (t) => `It leaves the list and reporters stop seeing it; ${reports(t)}. You can restore it from the Deleted filter.`,
    },
    onChanged,
  );
}
