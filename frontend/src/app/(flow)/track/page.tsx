import type { Metadata } from "next";
import { FindReport } from "@/components/report/FindReport";

export const metadata: Metadata = { title: "Find your report" };

export default function TrackPage() {
  return <FindReport />;
}
