"use server";

import { requireBuildAccess } from "@/lib/build-access";
import { revalidatePath } from "next/cache";
import { lockBuild } from "@/lib/build-history";
import { prisma } from "@/lib/prisma";

export async function setBuildVisibility(buildId: string, isPublic: boolean) {
  if (typeof buildId !== "string" || !buildId || buildId.length > 200 || typeof isPublic !== "boolean") {
    throw new Error("Invalid visibility request.");
  }
  const access = await requireBuildAccess(buildId);
  // Privacy is deliberately independent of restorable trip content.
  await prisma.$transaction(async tx => {
    await lockBuild(tx,access.id);
    const result = await tx.build.updateMany({ where: { id: access.id, userId: access.userId }, data: { isPublic } });
    if (result.count !== 1) throw new Error("Build access changed. Refresh and try again.");
  });
  revalidatePath(`/build/${access.id}`);
  revalidatePath("/profile/builds");
  revalidatePath("/discover");
}
