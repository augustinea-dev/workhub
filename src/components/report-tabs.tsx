import Link from "next/link";

const TABS = [
  { href: "/reports", label: "Utilization" },
  { href: "/reports/timesheets", label: "Open timesheets" },
  { href: "/reports/non-client", label: "Non-client hours" },
  { href: "/reports/project-types", label: "Project types" },
] as const;

export function ReportTabs({ current }: { current: (typeof TABS)[number]["href"] }) {
  return (
    <nav aria-label="Reports" className="-mx-4 mb-4 flex gap-1 overflow-x-auto px-4 text-sm font-medium sm:mx-0 sm:px-0">
      {TABS.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={current === t.href ? "page" : undefined}
          className={`shrink-0 rounded-md border px-3 py-1.5 ${
            current === t.href ? "border-stone-900 bg-stone-900 text-white" : "border-stone-200 bg-white text-stone-700 hover:border-stone-400"
          }`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
