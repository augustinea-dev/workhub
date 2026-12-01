import Link from "next/link";
import { FilterForm } from "@/components/client";
import { ReportTabs } from "@/components/report-tabs";
import { Empty, PageHeader } from "@/components/ui";
import { getCompanies, getWorkTypes, sp } from "@/lib/data";
import { daysBetween, formatDate, todayISO } from "@/lib/dates";
import { requireManager } from "@/lib/session";
import { loadTypeVolumes } from "@/lib/type-volume-report";
import { MAX_RANGE_DAYS, RANGES, resolveRange } from "@/lib/utilization";

const h = (n: number) => +n.toFixed(2);

export default async function ProjectTypeVolumesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  await requireManager();
  const range = resolveRange(sp(params.range), sp(params.from), sp(params.to), todayISO());
  const tooLong = daysBetween(range.from, range.to) > MAX_RANGE_DAYS;
  const [types, companies] = await Promise.all([getWorkTypes(), getCompanies()]);
  const client = companies.find((c) => c.id === sp(params.client));
  const report = tooLong ? null : await loadTypeVolumes({ from: range.from, to: range.to, types, clientId: client?.id ?? null });
  const qs = new URLSearchParams({
    range: range.preset,
    ...(range.preset === "custom" ? { from: range.from, to: range.to } : {}),
    ...(client ? { client: client.id } : {}),
  });
  const listHref = (typeId: string | null) =>
    `/projects?${new URLSearchParams({ status: "all", type: typeId ?? "none", ...(client ? { client: client.id } : {}) })}`;

  return (
    <>
      <PageHeader title="Reports" subtitle="Admins and PMs." />
      <ReportTabs current="/reports/project-types" />
      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-stone-200 px-4 py-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold">Project types</h2>
            <p className="max-w-3xl text-xs text-stone-500">
              {formatDate(range.from)} to {formatDate(range.to)}. How many projects of each type started, were open and were completed, and the hours
              logged on them in these dates.
            </p>
          </div>
          <a href={`/export/project-types?${qs}`} className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-stone-600 hover:bg-stone-100">
            Export CSV
          </a>
        </div>

        <FilterForm key={qs.toString()} className="flex flex-wrap items-end gap-2 border-b border-stone-200 bg-stone-50 px-4 py-3">
          <div>
            <label className="label" htmlFor="v_range">Dates</label>
            <select id="v_range" name="range" defaultValue={range.preset} className="input">
              {RANGES.map((r) => (
                <option key={r.value} value={r.value}>{r.label}</option>
              ))}
            </select>
          </div>
          {range.preset === "custom" && (
            <>
              <div>
                <label className="label" htmlFor="v_from">From</label>
                <input id="v_from" name="from" type="date" defaultValue={range.from} className="input" />
              </div>
              <div>
                <label className="label" htmlFor="v_to">To</label>
                <input id="v_to" name="to" type="date" defaultValue={range.to} className="input" />
              </div>
              <button type="submit" className="btn">Apply</button>
            </>
          )}
          <div>
            <label className="label" htmlFor="v_client">Client</label>
            <select id="v_client" name="client" defaultValue={client?.id ?? ""} className="input max-w-64">
              <option value="">All clients</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>{c.name}{c.active ? "" : " (inactive)"}</option>
              ))}
            </select>
          </div>
        </FilterForm>

        {!report ? (
          <Empty>Pick a range of a year or less.</Empty>
        ) : report.rows.length === 0 ? (
          <Empty>No projects started, open or completed in these dates.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr>
                  <th className="table-head">Project type</th>
                  <th className="table-head text-right" title="Start date in these dates (or created, when there's no start date)">Started</th>
                  <th className="table-head text-right" title="Active or On hold at some point in these dates">Open</th>
                  <th className="table-head text-right" title="Marked Complete in these dates">Completed</th>
                  <th className="table-head text-right">Hours logged</th>
                  <th className="table-head text-right">Billable hours</th>
                </tr>
              </thead>
              <tbody>
                {report.rows.map((r) => (
                  <tr key={r.id ?? "none"} className="border-b border-stone-100 hover:bg-stone-50">
                    <td className="table-cell">
                      <Link href={listHref(r.id)} className={`hover:underline ${r.id ? "font-medium" : "text-stone-500"}`}>
                        {r.name}
                      </Link>
                      {!r.active && <span className="ml-1 text-xs text-stone-400">(retired)</span>}
                    </td>
                    <td className="table-cell text-right tabular-nums">{r.started}</td>
                    <td className="table-cell text-right tabular-nums">{r.open}</td>
                    <td className="table-cell text-right tabular-nums">{r.completed}</td>
                    <td className="table-cell text-right tabular-nums">{h(r.hours)}</td>
                    <td className="table-cell text-right tabular-nums">{h(r.billable)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-stone-50 font-semibold">
                  <td className="table-cell">Total</td>
                  <td className="table-cell text-right tabular-nums">{report.total.started}</td>
                  <td className="table-cell text-right tabular-nums">{report.total.open}</td>
                  <td className="table-cell text-right tabular-nums">{report.total.completed}</td>
                  <td className="table-cell text-right tabular-nums">{h(report.total.hours)}</td>
                  <td className="table-cell text-right tabular-nums">{h(report.total.billable)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <p className="border-t border-stone-200 px-4 py-3 text-xs text-stone-500">
          <strong className="font-medium text-stone-700">Started:</strong> start date in these dates (created date if there&apos;s none).{" "}
          <strong className="font-medium text-stone-700">Open:</strong> Active or On hold at some point in these dates.{" "}
          <strong className="font-medium text-stone-700">Completed:</strong> marked Complete in these dates. Select a type to see its projects.
          &quot;Not set&quot; is projects without a type yet.
        </p>
      </section>
    </>
  );
}
