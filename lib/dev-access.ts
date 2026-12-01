import "server-only";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { notFound } from "next/navigation";

/** A public, editable username alone must never confer privileged access. */
export function isConfiguredAdminId(id: string): boolean {
  const configured = process.env.TRAILPICKER_ADMIN_USER_ID?.trim();
  return Boolean(configured && id === configured);
}

export async function requireDevAccess(): Promise<void> {
  // Fail closed if deployment has not explicitly designated an administrator.
  if (!process.env.TRAILPICKER_ADMIN_USER_ID?.trim()) notFound();
  const session = await auth();
  if (!session?.user?.email) notFound();
  const user = await prisma.user.findUnique({
    where: { email: session.user.email },
    select: { id: true, username: true },
  });
  if (!user || user.username !== "admin" || !isConfiguredAdminId(user.id)) notFound();
}
