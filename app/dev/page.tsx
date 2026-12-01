import type { Metadata } from "next";
import { requireDevAccess } from "@/lib/dev-access";
import DesignPlayground from "@/components/dev/DesignPlayground";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Design system | TrailPicker",
  robots: { index: false, follow: false },
};

export default async function DevPage() {
  await requireDevAccess();
  return <DesignPlayground />;
}
