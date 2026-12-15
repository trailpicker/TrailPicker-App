import TemplateHeader from "@/components/profile/TemplateHeader";
import MyMealsLibrary from "@/components/profile/MyMealsLibrary";
import { getRemoteMealLibrary } from "@/lib/meal-template-actions";
import { emptyMealLibrary } from "@/lib/meal-planning";

export default async function MyMealsPage({searchParams}: {searchParams: Promise<{recipe?:string;create?:string}>}) {
  const remote = await getRemoteMealLibrary();
  const library = remote?.library ?? emptyMealLibrary();
  const {recipe,create} = await searchParams;
  const selected = library.recipes.find(r => r.id === recipe);
  return <>
    <TemplateHeader active="templates/meals"/>
    {recipe && !selected && <p role="status" className="mb-4 text-sm text-amber-800">This recipe is no longer available.</p>}
    <MyMealsLibrary key={JSON.stringify([recipe,create])} initialLibrary={library} recipeId={selected?.id}
      createMeal={!recipe && create === "meal"}/>
  </>;
}
