import Link from "next/link";

const tabs = [
  ["templates", "All"], ["templates/gear", "Gear"], ["templates/food", "Food"], ["templates/meals", "Meals"],
] as const;

export default function TemplateHeader({ active }: { active: typeof tabs[number][0] }) {
  return (
    <header className="mb-6">
      <h2 className="text-3xl font-bold tracking-tight text-slate-950">My Templates</h2>
      <nav aria-label="Template categories" className="mt-4 flex flex-wrap gap-1 border-b border-slate-200 sm:gap-4">
        {tabs.map(([path, name]) => (
          <Link key={path} href={`/profile/${path}`} aria-current={path === active ? "page" : undefined}
            className="border-b-2 border-transparent px-2 py-3 text-sm font-semibold text-slate-500 hover:text-green-900 aria-[current=page]:border-green-700 aria-[current=page]:text-green-900 sm:px-4">
            {name}
          </Link>
        ))}
      </nav>
    </header>
  );
}
