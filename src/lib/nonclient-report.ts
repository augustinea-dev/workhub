import { createClient } from "@/lib/supabase/server";
import { pages } from "@/lib/utilization";
import type { Profile, TimeCategory, TimeCategoryKind } from "@/lib/types";

export const KIND_FILTERS: { value: "" | TimeCategoryKind; label: string }[] = [
  { value: "", label: "All General Time" },
  { value: "work", label: "Agency work" },
  { value: "time_off", label: "Time off" },
  { value: "holiday", label: "Holidays" },
];

export type NonClientRow = { person: Profile; hours: Record<string, number>; total: number };

export async function loadNonClientReport(opts: {
  from: string;
  to: string;
  people: Profile[];
  categories: TimeCategory[];
  kind: "" | TimeCategoryKind;
}): Promise<{ columns: TimeCategory[]; rows: NonClientRow[]; totals: Record<string, number>; total: number }> {
  const supabase = await createClient();
  const wanted = opts.categories.filter((c) => !opts.kind || c.kind === opts.kind);
  const ids = new Set(wanted.map((c) => c.id));
  const people = new Map(opts.people.map((p) => [p.id, p]));
  const entries = await pages<{ user_id: string; category_id: string; hours: number | string }>((a, b) =>
    supabase
      .from("time_entries")
      .select("user_id, category_id, hours")
      .not("category_id", "is", null)
      .gte("work_date", opts.from)
      .lte("work_date", opts.to)
      .order("id")
      .range(a, b),
  );
  const byPerson = new Map<string, NonClientRow>();
  const totals: Record<string, number> = {};
  for (const e of entries) {
    const person = people.get(e.user_id);
    if (!person || !ids.has(e.category_id)) continue;
    const h = Number(e.hours);
    const row = byPerson.get(e.user_id) ?? { person, hours: {}, total: 0 };
    row.hours[e.category_id] = (row.hours[e.category_id] ?? 0) + h;
    row.total += h;
    byPerson.set(e.user_id, row);
    totals[e.category_id] = (totals[e.category_id] ?? 0) + h;
  }
  const columns = wanted.filter((c) => (totals[c.id] ?? 0) > 0);
  const rows = [...byPerson.values()].sort((a, b) => a.person.full_name.localeCompare(b.person.full_name));
  return { columns, rows, totals, total: rows.reduce((s, r) => s + r.total, 0) };
}

export const hrs = (n: number | undefined) => (n ? +n.toFixed(2) : 0);
