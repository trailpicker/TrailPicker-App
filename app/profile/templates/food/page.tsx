import TemplateHeader from "@/components/profile/TemplateHeader";
import MyFoodsLibrary from "@/components/profile/MyFoodsLibrary";
import { getRemoteFoodLibrary } from "@/lib/food-library-actions";

type Params = { food?: string; kit?: string; revision?: string; create?: string };

export default async function MyFoodsPage({searchParams}: {searchParams: Promise<Params>}) {
  const remote = await getRemoteFoodLibrary();
  if (!remote) return <p>Sign in to manage My Foods.</p>;
  const {food, kit, revision, create} = await searchParams;
  // Foods have positional IDs. A stale index could point at a different food after a deletion.
  const index = typeof food === "string" && /^\d+$/.test(food) && revision === String(remote.revision)
    ? Number(food) : -1;
  const validFood = !!remote.library.foods[index];
  const bundle = remote.library.bundles.find(b => b.id === kit);
  const stale = food !== undefined ? !validFood : kit !== undefined && !bundle;
  return <>
    <TemplateHeader active="templates/food"/>
    {stale && <p role="status" className="mb-4 text-sm text-amber-800">Your food library changed. Select the item again below.</p>}
    <MyFoodsLibrary key={JSON.stringify([food,kit,revision,create])} initial={remote}
      foodIndex={validFood ? index : undefined} kitId={food === undefined ? bundle?.id : undefined}
      create={food === undefined && kit === undefined ? create : undefined}/>
  </>;
}
