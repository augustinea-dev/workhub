import { createClient } from "@/lib/supabase/server";
import { pages } from "@/lib/utilization";
import type { WorkType } from "@/lib/types";

type ProjectRow = {
  id: string;
  work_type_id: string | null;
  company_id: string | null;
  status: string;
  start_date: string | null;
  created_at: string;
  status_changed_at: string | null;
};

export type VolumeRow = { id: string | null; name: string; active: boolean; started: number; open: number; completed: number; hours: number; billable: number };

const closed = (s: string) => s === "complete" || s === "cancelled";

export async function loadTypeVolumes(opts: { from: string; to: string; types: WorkType[]; clientId: string | null }): Promise<{ rows: VolumeRow[]; total: VolumeRow }> {
  const supabase = await createClient();
  let query = supabase.from("projects").select("id, work_type_id, company_id, status, start_date, created_at, status_changed_at");
  if (opts.clientId) query = query.eq("company_id", opts.clientId);
  const { data } = await query;
  const projects = (data ?? []) as ProjectRow[];
  const typeOf = new Map(projects.map((p) => [p.id, p.work_type_id]));
  const entries = projects.length
    ? await pages<{ project_id: string; hours: number | string; hour_type: string }>((a, b) =>
        supabase
          .from("time_entries")
          .select("project_id, hours, hour_type")
          .not("project_id", "is", null)
          .gte("work_date", opts.from)
          .lte("work_date", opts.to)
          .order("id")
          .range(a, b),
      )
    : [];

  const rows = new Map<string | null, VolumeRow>();
  const row = (id: string | null) => {
    let r = rows.get(id);
    if (!r) {
      const t = opts.types.find((x) => x.id === id);
      r = { id, name: t?.name ?? "Not set", active: t?.active ?? true, started: 0, open: 0, completed: 0, hours: 0, billable: 0 };
      rows.set(id, r);
    }
    return r;
  };

  for (const p of projects) {
    const start = p.start_date ?? p.created_at.slice(0, 10);
    const changed = p.status_changed_at?.slice(0, 10) ?? null;
    const r = row(p.work_type_id);
    if (start >= opts.from && start <= opts.to) r.started++;
    if (start <= opts.to && p.status !== "planning" && (!closed(p.status) || (changed !== null && changed >= opts.from))) r.open++;
    if (p.status === "complete" && changed !== null && changed >= opts.from && changed <= opts.to) r.completed++;
  }
  for (const e of entries) {
    if (!typeOf.has(e.project_id)) continue;
    const r = row(typeOf.get(e.project_id) ?? null);
    r.hours += Number(e.hours);
    if (e.hour_type === "billable") r.billable += Number(e.hours);
  }

  const list = [...rows.values()]
    .filter((r) => r.started || r.open || r.completed || r.hours)
    .sort((a, b) => (a.id === null ? 1 : b.id === null ? -1 : b.started - a.started || b.open - a.open || a.name.localeCompare(b.name)));
  const total = list.reduce(
    (t, r) => ({ ...t, started: t.started + r.started, open: t.open + r.open, completed: t.completed + r.completed, hours: t.hours + r.hours, billable: t.billable + r.billable }),
    { id: null, name: "Total", active: true, started: 0, open: 0, completed: 0, hours: 0, billable: 0 } as VolumeRow,
  );
  return { rows: list, total };
}
