import { addDays, todayISO, weekStart } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";
import { pages } from "@/lib/utilization";
import type { Profile, TimesheetStatus } from "@/lib/types";

export const WEEK_COUNTS = [4, 8, 13, 26] as const;

export type WeekState = TimesheetStatus | "not_started" | "before_start";
export type WeekCell = { week: string; state: WeekState; hours: number; required: number };
export type TimesheetRow = { person: Profile; cells: WeekCell[]; open: number };

export const WEEK_STATE: Record<WeekState, { label: string; tone: string }> = {
  approved: { label: "Approved", tone: "bg-emerald-100 text-emerald-900" },
  submitted: { label: "Waiting for approval", tone: "bg-sky-100 text-sky-900" },
  returned: { label: "Returned", tone: "bg-amber-100 text-amber-900" },
  open: { label: "Not submitted", tone: "bg-rose-100 text-rose-900" },
  not_started: { label: "Not submitted", tone: "bg-rose-100 text-rose-900" },
  before_start: { label: "Not yet started", tone: "bg-stone-100 text-stone-500" },
};

export function reportWeeks(count: number, today = todayISO()): string[] {
  const last = addDays(weekStart(today), -7);
  return Array.from({ length: count }, (_, i) => addDays(last, -7 * (count - 1 - i)));
}

export async function loadTimesheetReport(people: (Profile & { created_at?: string })[], weeks: string[]): Promise<TimesheetRow[]> {
  if (!weeks.length || !people.length) return [];
  const from = weeks[0];
  const to = addDays(weeks[weeks.length - 1], 6);
  const supabase = await createClient();
  const ids = people.map((p) => p.id);
  const [sheets, entries, { data: joined }] = await Promise.all([
    pages<{ user_id: string; week_start: string; status: TimesheetStatus }>((a, b) =>
      supabase.from("timesheets").select("user_id, week_start, status").gte("week_start", from).lte("week_start", weeks[weeks.length - 1]).in("user_id", ids).order("id").range(a, b),
    ),
    pages<{ user_id: string; work_date: string; hours: number | string }>((a, b) =>
      supabase.from("time_entries").select("user_id, work_date, hours").gte("work_date", from).lte("work_date", to).in("user_id", ids).order("id").range(a, b),
    ),
    supabase.from("profiles").select("id, created_at").in("id", ids),
  ]);
  const status = new Map(sheets.map((s) => [`${s.user_id}|${s.week_start}`, s.status]));
  const hours = new Map<string, number>();
  for (const e of entries) {
    const key = `${e.user_id}|${weekStart(e.work_date)}`;
    hours.set(key, (hours.get(key) ?? 0) + Number(e.hours));
  }
  const startWeek = new Map(((joined ?? []) as { id: string; created_at: string }[]).map((p) => [p.id, weekStart(p.created_at.slice(0, 10))]));

  return people.map((person) => {
    const cells = weeks.map((week): WeekCell => {
      const key = `${person.id}|${week}`;
      const started = startWeek.get(person.id);
      const state: WeekState = started && week < started ? "before_start" : (status.get(key) ?? "not_started");
      return { week, state, hours: +(hours.get(key) ?? 0).toFixed(2), required: Number(person.weekly_hours) };
    });
    return { person, cells, open: cells.filter((c) => c.state !== "approved" && c.state !== "before_start").length };
  });
}
