import { redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { changeSavedBuild } from "@/app/discover/actions";

import TemplateHeader from "@/components/profile/TemplateHeader";

export default async function GearTemplatesPage() {
  const session = await auth();
  if (!session?.user?.email) redirect("/api/auth/signin?callbackUrl=/profile/templates");
  const saved = await prisma.savedBuild.findMany({
    where: { user: { email: session.user.email }, build: { isPublic: true, items: { some: {} } } },
    orderBy: { createdAt: "desc" },
    select: { build: { select: { id: true, name: true, _count: { select: { items: true } } } } },
  });
  return <section>
    <TemplateHeader active="templates/gear"/>
    <div className="mt-6 grid gap-3">
      {saved.map(({build}) => <div key={build.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <Link className="min-w-0 flex-1 font-semibold text-green-900" href={`/discover/packs/${encodeURIComponent(build.id)}`}>{build.name}<span className="block text-xs font-normal text-slate-500">{build._count.items} gear entries</span></Link>
        <form action={changeSavedBuild}><input type="hidden" name="buildId" value={build.id}/><input type="hidden" name="intent" value="unsave"/><button className="rounded-lg border px-3 py-2 text-sm">Remove</button></form>
      </div>)}
      {!saved.length && <div className="rounded-xl border border-dashed p-8 text-center text-sm text-slate-500">No saved gear packs yet. <Link href="/discover" className="font-semibold text-green-800 underline">Explore packs</Link></div>}
    </div>
  </section>;
}
