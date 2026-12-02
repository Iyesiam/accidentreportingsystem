import type { Metadata } from "next";
import { FollowReport } from "@/components/report/FollowReport";

// a private link: never listed by search engines, never sent on to other sites
export const metadata: Metadata = { title: "Your report", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function FollowPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  return <FollowReport reportKey={key} />;
}
