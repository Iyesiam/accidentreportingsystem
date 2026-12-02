"use client";

import { Smartphone } from "lucide-react";
import { RequirePermission } from "@/components/auth/AuthProvider";
import { MyReports } from "@/components/reports/MyReports";
import { PageHeader } from "@/components/ui/PageHeader";
import { P } from "@/lib/permissions";

export default function Page() {
  return (
    <RequirePermission permission={P.SEND_REPORTS}>
      <PageHeader icon={Smartphone} title="My reports" subtitle="Every accident you reported while signed in." />
      <MyReports />
    </RequirePermission>
  );
}
