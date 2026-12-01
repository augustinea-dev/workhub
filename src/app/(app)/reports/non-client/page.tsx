import { FilterForm } from "@/components/client";
import { ReportTabs } from "@/components/report-tabs";
import { Empty, PageHeader } from "@/components/ui";
import { getPeople, getTeams, getTimeCategories, sp } from "@/lib/data";
import { daysBetween, formatDate, todayISO } from "@/lib/dates";
import { KIND_FILTERS, hrs, loadNonClientReport } from "@/lib/nonclient-report";
import { requireManager } from "@/lib/session";
import { MAX_RANGE_DAYS, RANGES, resolveRange } from "@/lib/utilization";

export default async function NonClientHoursPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  await requireManager();
  const range = resolveRange(sp(params.range), sp(params.from), sp(params.to), todayISO());
  const tooLong = daysBetween(range.from, range.to) > MAX_RANGE_DAYS;
  const kind = KIND_FILTERS.find((k) => k.value === (sp(params.kind) ?? ""))?.value ?? "";
  const [people, teams, categories] = await Promise.all([getPeople(), getTeams(), getTimeCategories()]);
  const activeTeams = teams.filter((t) => t.active);
  const team = activeTeams.find((t) => t.id === sp(params.team));
  const inScope = people.filter((p) => !team || team.member_ids.includes(p.id));
  const report = tooLong ? null : await loadNonClientReport({ from: range.from, to: range.to, people: inScope, categories, kind });
  const qs = new URLSearchParams({
    range: range.preset,
    ...(range.preset === "custom" ? { from: range.from, to: range.to } : {}),
    ...(team ? { team: team.id } : {}),
    ...(kind ? { kind } : {}),
  });
  const groups = report ? [...new Set(report.columns.map((c) => c.group_name))] : [];

  return (
    <>
      <PageHeader title="Reports" subtitle="Admins and PMs." />
      <ReportTabs current="/reports/non-client" />
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-200 px-4 py-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">Non-client hours</h2>
            <p className="max-w-3xl text-xs text-stone-500">
              {formatDate(range.from)} to {formatDate(range.to)}. Hours logged to General Time rows (Agency and Non-Client: internal work, time off and
              holidays), by person and row, whether or not the week is submitted.
            </p>
          </div>
          <a href={`/export/non-client?${qs}`} className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-stone-600 hover:bg-stone-100">
            Export CSV
          </a>
        </div>

        <FilterForm key={qs.toString()} className="flex flex-wrap items-end gap-2 border-b border-stone-200 bg-stone-50 px-4 py-3">
          <div>
            <label className="label" htmlFor="n_range">Dates</label>
            <select id="n_range" name="range" defaultValue={range.preset} className="input">
              {RANGES.map((r) => (
                <option key={r.value} value={r.value}>{r.label}</option>
              ))}
            </select>
          </div>
          {range.preset === "custom" && (
            <>
              <div>
                <label className="label" htmlFor="n_from">From</label>
                <input id="n_from" name="from" type="date" defaultValue={range.from} className="input" />
              </div>
              <div>
                <label className="label" htmlFor="n_to">To</label>
                <input id="n_to" name="to" type="date" defaultValue={range.to} className="input" />
              </div>
              <button type="submit" className="btn">Apply</button>
            </>
          )}
          <div>
            <label className="label" htmlFor="n_kind">Show</label>
            <select id="n_kind" name="kind" defaultValue={kind} className="input">
              {KIND_FILTERS.map((k) => (
                <option key={k.value} value={k.value}>{k.label}</option>
              ))}
            </select>
          </div>
          {activeTeams.length > 0 && (
            <div>
              <label className="label" htmlFor="n_team">Team</label>
              <select id="n_team" name="team" defaultValue={team?.id ?? ""} className="input">
                <option value="">Everyone</option>
                {activeTeams.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </div>
          )}
        </FilterForm>

        {!report ? (
          <Empty>Pick a range of a year or less.</Empty>
        ) : report.rows.length === 0 ? (
          <Empty>No General Time hours in these dates.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr>
                  <th className="table-head sticky left-0 z-10 bg-white" rowSpan={2}>Person</th>
                  {groups.map((g) => (
                    <th key={g} colSpan={report.columns.filter((c) => c.group_name === g).length} className="table-head border-l border-stone-200 text-center">
                      {g}
                    </th>
                  ))}
                  <th className="table-head border-l border-stone-200 text-right" rowSpan={2}>Total</th>
                </tr>
                <tr>
                  {report.columns.map((c, i) => (
                    <th
                      key={c.id}
                      className={`table-head text-right ${i === 0 || report.columns[i - 1].group_name !== c.group_name ? "border-l border-stone-200" : ""}`}
                    >
                      {c.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.rows.map((r) => (
                  <tr key={r.person.id} className="border-b border-stone-100 hover:bg-stone-50">
                    <td className="table-cell sticky left-0 z-10 bg-white font-medium">
                      {r.person.full_name}
                      {!r.person.active && <span className="ml-1 text-xs font-normal text-stone-400">(inactive)</span>}
                    </td>
                    {report.columns.map((c, i) => (
                      <td
                        key={c.id}
                        className={`table-cell text-right tabular-nums ${r.hours[c.id] ? "" : "text-stone-300"} ${i === 0 || report.columns[i - 1].group_name !== c.group_name ? "border-l border-stone-100" : ""}`}
                      >
                        {hrs(r.hours[c.id])}
                      </td>
                    ))}
                    <td className="table-cell border-l border-stone-100 text-right font-semibold tabular-nums">{hrs(r.total)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-stone-50 font-semibold">
                  <td className="table-cell sticky left-0 z-10 bg-stone-50">Total</td>
                  {report.columns.map((c, i) => (
                    <td
                      key={c.id}
                      className={`table-cell text-right tabular-nums ${i === 0 || report.columns[i - 1].group_name !== c.group_name ? "border-l border-stone-100" : ""}`}
                    >
                      {hrs(report.totals[c.id])}
                    </td>
                  ))}
                  <td className="table-cell border-l border-stone-100 text-right tabular-nums">{hrs(report.total)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <p className="border-t border-stone-200 px-4 py-3 text-xs text-stone-500">
          Only rows with hours in these dates are shown. Client project time is in Utilization.
        </p>
      </section>
    </>
  );
}
