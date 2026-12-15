import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getRemoteFoodLibrary } from "@/lib/food-library-actions";
import { getRemoteMealLibrary } from "@/lib/meal-template-actions";
import { mealSlotTitle } from "@/lib/meal-planning";
import { foodQuantityLabel } from "@/lib/food-inventory";
import TemplateHeader from "@/components/profile/TemplateHeader";
import TemplateIndex, { type Entry } from "@/components/profile/TemplateIndex";

import { prisma } from "@/lib/prisma";
export default async function TemplatesPage() {
  const session = await auth();
  if (!session?.user?.email) redirect("/api/auth/signin?callbackUrl=/profile/templates");
  const [foods, meals] = await Promise.all([getRemoteFoodLibrary(), getRemoteMealLibrary()]);
  if (!foods || !meals) redirect("/profile");
  const saved = await prisma.savedBuild.findMany({
    where: { user: { email: session.user.email }, build: { isPublic: true, items: { some: {} } } },
    orderBy: { createdAt: "desc" },
    select: { build: { select: { id: true, name: true, _count: { select: { items: true } } } } },
  });
  const entries: Entry[] = saved.map(({build}) => ({
    kind: "Gear template", name: build.name, keywords: "gear pack",
    detail: `${build._count.items} gear entries`, href: `/discover/packs/${encodeURIComponent(build.id)}`,
  }));
  foods.library.foods.forEach((food, index) => entries.push({
    kind: "Food", name: food.name, keywords: food.category ?? "",
    detail: foodQuantityLabel(food, food.startingUnits) + (food.gramsPerUnit == null ? "" : ` · ${food.gramsPerUnit} g/unit`),
    href: `/profile/templates/food?food=${index}&revision=${foods.revision}`,
  }));
  for (const kit of foods.library.bundles) entries.push({
    kind: "Food kit", name: kit.name, keywords: kit.items.map(item => item.name).join(" "),
    detail: `${kit.items.length} saved foods`, href: "/profile/templates/food?kit=" + encodeURIComponent(kit.id),
  });
  for (const meal of meals.library.recipes) entries.push({
    kind: "Meal", name: meal.name, keywords: meal.ingredients.map(item => item.foodName).join(" "),
    detail: `${mealSlotTitle[meal.slot]} · ${meal.ingredients.length} ingredients · Serves ${meal.serves}`,
    href: "/profile/templates/meals?recipe=" + encodeURIComponent(meal.id),
  });
  return <><TemplateHeader active="templates"/><TemplateIndex entries={entries}/></>;
}
