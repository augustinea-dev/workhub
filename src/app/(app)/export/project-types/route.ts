import type { NextRequest } from "next/server";
import { csvResponse } from "@/lib/csv";
import { getCompanies, getWorkTypes } from "@/lib/data";
import { daysBetween, todayISO } from "@/lib/dates";
import { canManageWork } from "@/lib/roles";
import { requireProfile } from "@/lib/session";
import { loadTypeVolumes } from "@/lib/type-volume-report";
import { MAX_RANGE_DAYS, resolveRange } from "@/lib/utilization";

export async function GET(request: NextRequest) {
  const me = await requireProfile();
  if (!canManageWork(me.role)) return new Response("Admins and PMs only.", { status: 403 });
  const q = request.nextUrl.searchParams;
  const range = resolveRange(q.get("range") ?? undefined, q.get("from") ?? undefined, q.get("to") ?? undefined, todayISO());
  if (daysBetween(range.from, range.to) > MAX_RANGE_DAYS) return new Response("Pick a range of a year or less.", { status: 400 });
  const [types, companies] = await Promise.all([getWorkTypes(), getCompanies()]);
  const client = companies.find((c) => c.id === q.get("client"));
  const { rows, total } = await loadTypeVolumes({ from: range.from, to: range.to, types, clientId: client?.id ?? null });
  const line = (r: typeof total) => [r.name, r.started, r.open, r.completed, +r.hours.toFixed(2), +r.billable.toFixed(2)];
  return csvResponse(
    `project-types-${range.from}-to-${range.to}.csv`,
    ["Project type", "Started", "Open", "Completed", "Hours logged", "Billable hours"],
    [...rows.map(line), line(total)],
  );
}
