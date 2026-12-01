import type { NextRequest } from "next/server";
import { csvResponse } from "@/lib/csv";
import { getPeople, getTeams } from "@/lib/data";
import { addDays } from "@/lib/dates";
import { canManageWork } from "@/lib/roles";
import { requireProfile } from "@/lib/session";
import { WEEK_COUNTS, WEEK_STATE, loadTimesheetReport, reportWeeks } from "@/lib/timesheet-report";

export async function GET(request: NextRequest) {
  const me = await requireProfile();
  if (!canManageWork(me.role)) return new Response("Admins and PMs only.", { status: 403 });
  const q = request.nextUrl.searchParams;
  const count = WEEK_COUNTS.find((n) => String(n) === q.get("weeks")) ?? 4;
  const [people, teams] = await Promise.all([getPeople(), getTeams()]);
  const team = teams.find((t) => t.active && t.id === q.get("team"));
  const weeks = reportWeeks(count);
  const inScope = people.filter((p) => p.active && (!team || team.member_ids.includes(p.id))).sort((a, b) => a.full_name.localeCompare(b.full_name));
  const rows = await loadTimesheetReport(inScope, weeks);
  const kept = q.get("show") === "all" ? rows : rows.filter((r) => r.open > 0);
  return csvResponse(
    `open-timesheets-${weeks[0]}-to-${addDays(weeks[weeks.length - 1], 6)}.csv`,
    ["Person", "Email", "Week starting", "Status", "Hours logged", "Weekly hours", "Short by"],
    kept.flatMap((r) =>
      r.cells
        .filter((c) => c.state !== "before_start")
        .map((c) => [r.person.full_name, r.person.email, c.week, WEEK_STATE[c.state].label, c.hours, c.required, Math.max(0, +(c.required - c.hours).toFixed(2))]),
    ),
  );
}
