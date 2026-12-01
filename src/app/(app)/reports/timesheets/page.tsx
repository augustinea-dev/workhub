import Link from "next/link";
import { FilterForm } from "@/components/client";
import { ReportTabs } from "@/components/report-tabs";
import { Empty, PageHeader } from "@/components/ui";
import { getPeople, getTeams, sp } from "@/lib/data";
import { addDays, formatDate } from "@/lib/dates";
import { requireManager } from "@/lib/session";
import { WEEK_COUNTS, WEEK_STATE, loadTimesheetReport, reportWeeks, type WeekState } from "@/lib/timesheet-report";

const SHORT: Record<WeekState, string> = {
  approved: "Approved",
  submitted: "Waiting",
  returned: "Returned",
  open: "Missing",
  not_started: "Missing",
  before_start: "",
};

export default async function OpenTimesheetsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const me = await requireManager();
  const count = WEEK_COUNTS.find((n) => String(n) === sp(params.weeks)) ?? 4;
  const showAll = sp(params.show) === "all";
  const [people, teams] = await Promise.all([getPeople(), getTeams()]);
  const activeTeams = teams.filter((t) => t.active);
  const team = activeTeams.find((t) => t.id === sp(params.team));
  const weeks = reportWeeks(count);
  const inScope = people
    .filter((p) => p.active && (!team || team.member_ids.includes(p.id)))
    .sort((a, b) => a.full_name.localeCompare(b.full_name));
  const all = await loadTimesheetReport(inScope, weeks);
  const rows = showAll ? all : all.filter((r) => r.open > 0);
  const cells = all.flatMap((r) => r.cells);
  const tally = (states: WeekState[]) => cells.filter((c) => states.includes(c.state)).length;
  const qs = new URLSearchParams({ weeks: String(count), ...(team ? { team: team.id } : {}), ...(showAll ? { show: "all" } : {}) });

  return (
    <>
      <PageHeader title="Reports" subtitle="Admins and PMs." />
      <ReportTabs current="/reports/timesheets" />
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-200 px-4 py-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">Open timesheets</h2>
            <p className="max-w-3xl text-xs text-stone-500">
              Each person&apos;s timesheet for the last {count} finished weeks ({formatDate(weeks[0])} to {formatDate(addDays(weeks[weeks.length - 1], 6))}),
              with hours logged against their weekly hours. This week is left out until it ends.
            </p>
          </div>
          <a href={`/export/timesheets?${qs}`} className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-stone-600 hover:bg-stone-100">
            Export CSV
          </a>
        </div>

        <FilterForm key={qs.toString()} className="flex flex-wrap items-end gap-2 border-b border-stone-200 bg-stone-50 px-4 py-3">
          <div>
            <label className="label" htmlFor="t_weeks">Weeks</label>
            <select id="t_weeks" name="weeks" defaultValue={String(count)} className="input">
              {WEEK_COUNTS.map((n) => (
                <option key={n} value={n}>Last {n} weeks</option>
              ))}
            </select>
          </div>
          {activeTeams.length > 0 && (
            <div>
              <label className="label" htmlFor="t_team">Team</label>
              <select id="t_team" name="team" defaultValue={team?.id ?? ""} className="input">
                <option value="">Everyone</option>
                {activeTeams.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="label" htmlFor="t_show">People</label>
            <select id="t_show" name="show" defaultValue={showAll ? "all" : ""} className="input">
              <option value="">With open weeks</option>
              <option value="all">Everyone</option>
            </select>
          </div>
        </FilterForm>

        <div className="flex flex-wrap gap-2 border-b border-stone-200 px-4 py-3 text-sm">
          {(
            [
              ["Not submitted", tally(["open", "not_started"]), WEEK_STATE.open.tone],
              ["Waiting for approval", tally(["submitted"]), WEEK_STATE.submitted.tone],
              ["Returned", tally(["returned"]), WEEK_STATE.returned.tone],
              ["Approved", tally(["approved"]), WEEK_STATE.approved.tone],
            ] as const
          ).map(([label, n, tone]) => (
            <span key={label} className={`rounded-full px-3 py-1 font-medium ${n ? tone : "bg-stone-100 text-stone-400"}`}>
              {n} {label.toLowerCase()}
            </span>
          ))}
        </div>

        {rows.length === 0 ? (
          <Empty>{showAll ? "Nobody to show." : "Every timesheet in these weeks is approved."}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr>
                  <th className="table-head sticky left-0 z-10 bg-white">Person</th>
                  {weeks.map((w) => (
                    <th key={w} className="table-head whitespace-nowrap text-center">Week of {formatDate(w)}</th>
                  ))}
                  <th className="table-head text-right">Open</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.person.id} className="border-b border-stone-100 hover:bg-stone-50">
                    <td className="table-cell sticky left-0 z-10 bg-white">
                      <span className="font-medium">{r.person.full_name}</span>
                      <span className="block text-xs text-stone-500">{Number(r.person.weekly_hours)} h a week</span>
                    </td>
                    {r.cells.map((c) => {
                      const short = c.required > 0 && c.hours < c.required && c.state !== "before_start";
                      const body = (
                        <>
                          {c.state === "before_start" ? (
                            <span className="text-xs text-stone-400" title="Before they joined Workhub">—</span>
                          ) : (
                            <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${WEEK_STATE[c.state].tone}`} title={WEEK_STATE[c.state].label}>
                              {SHORT[c.state]}
                            </span>
                          )}
                          {c.state !== "before_start" && (
                            <span className={`block text-xs tabular-nums ${short ? "text-red-700" : "text-stone-500"}`}>
                              {c.hours} of {c.required} h
                            </span>
                          )}
                        </>
                      );
                      return (
                        <td key={c.week} className="table-cell text-center">
                          {me.role === "admin" && c.state !== "before_start" ? (
                            <Link href={`/time?week=${c.week}&user=${r.person.id}`} className="block rounded-md py-0.5 hover:bg-stone-100" aria-label={`${r.person.full_name}, week of ${formatDate(c.week)}: ${WEEK_STATE[c.state].label}, ${c.hours} of ${c.required} hours`}>
                              {body}
                            </Link>
                          ) : (
                            body
                          )}
                        </td>
                      );
                    })}
                    <td className={`table-cell text-right tabular-nums ${r.open ? "font-semibold text-rose-700" : "text-stone-400"}`}>{r.open}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="border-t border-stone-200 px-4 py-3 text-xs text-stone-500">
          Missing means the week hasn&apos;t been submitted. Waiting means it&apos;s submitted and needs approval (Time, then Approvals). Hours in red are
          below the person&apos;s weekly hours. {me.role === "admin" ? "Select a week to open that timesheet." : ""}
        </p>
      </section>
    </>
  );
}
