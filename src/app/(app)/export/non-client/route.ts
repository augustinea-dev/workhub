import type { NextRequest } from "next/server";
import { csvResponse } from "@/lib/csv";
import { getPeople, getTeams, getTimeCategories } from "@/lib/data";
import { daysBetween, todayISO } from "@/lib/dates";
import { KIND_FILTERS, hrs, loadNonClientReport } from "@/lib/nonclient-report";
import { canManageWork } from "@/lib/roles";
import { requireProfile } from "@/lib/session";
import { MAX_RANGE_DAYS, resolveRange } from "@/lib/utilization";

export async function GET(request: NextRequest) {
  const me = await requireProfile();
  if (!canManageWork(me.role)) return new Response("Admins and PMs only.", { status: 403 });
  const q = request.nextUrl.searchParams;
  const range = resolveRange(q.get("range") ?? undefined, q.get("from") ?? undefined, q.get("to") ?? undefined, todayISO());
  if (daysBetween(range.from, range.to) > MAX_RANGE_DAYS) return new Response("Pick a range of a year or less.", { status: 400 });
  const kind = KIND_FILTERS.find((k) => k.value === (q.get("kind") ?? ""))?.value ?? "";
  const [people, teams, categories] = await Promise.all([getPeople(), getTeams(), getTimeCategories()]);
  const team = teams.find((t) => t.active && t.id === q.get("team"));
  const report = await loadNonClientReport({
    from: range.from,
    to: range.to,
    people: people.filter((p) => !team || team.member_ids.includes(p.id)),
    categories,
    kind,
  });
  return csvResponse(
    `non-client-hours-${range.from}-to-${range.to}.csv`,
    ["Person", "Email", ...report.columns.map((c) => `${c.group_name}: ${c.name}`), "Total"],
    [
      ...report.rows.map((r) => [r.person.full_name, r.person.email, ...report.columns.map((c) => hrs(r.hours[c.id])), hrs(r.total)]),
      ["Total", "", ...report.columns.map((c) => hrs(report.totals[c.id])), hrs(report.total)],
    ],
  );
}
