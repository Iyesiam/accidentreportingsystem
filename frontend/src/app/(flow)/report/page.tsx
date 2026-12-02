import type { Metadata } from "next";
import { ReportFlow } from "@/components/report/ReportFlow";

export const metadata: Metadata = { title: "Report an accident" };

export default function ReportPage() {
  return <ReportFlow />;
}
