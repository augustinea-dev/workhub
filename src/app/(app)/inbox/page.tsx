import Link from "next/link";
import { markAllRead } from "../actions";
import { LiveRefresh, SubmitButton } from "@/components/client";
import { Empty, PageHeader } from "@/components/ui";
import { sp } from "@/lib/data";
import { formatTimestamp } from "@/lib/dates";
import { INBOX_FILTERS, inboxFilter, inboxTag } from "@/lib/inbox";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import type { NotificationEvent } from "@/lib/types";
import { proofingOn } from "@/lib/proofing";

function inboxHref(type: string | undefined, unreadOnly: boolean) {
  const q = new URLSearchParams();
  if (type) q.set("type", type);
  if (unreadOnly) q.set("unread", "1");
  const s = q.toString();
  return s ? `/inbox?${s}` : "/inbox";
}

export default async function InboxPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const me = await requireProfile();
  const proofs = proofingOn(me.role);
  const filters = INBOX_FILTERS.filter((f) => proofs || !f.proof);
  const active = filters.find((f) => f === inboxFilter(sp(params.type)));
  const unreadOnly = sp(params.unread) === "1";
  const supabase = await createClient();

  let query = supabase
    .from("notification_events")
    .select("id, kind, summary, task_id, project_id, timesheet_id, read_at, created_at")
    .eq("recipient_id", me.id);
  let unreadQuery = supabase.from("notification_events").select("kind").eq("recipient_id", me.id).is("read_at", null);
  if (!proofs) {
    query = query.is("proof_id", null);
    unreadQuery = unreadQuery.is("proof_id", null);
  }
  if (active) query = query.in("kind", active.kinds);
  if (unreadOnly) query = query.is("read_at", null);
  const [{ data }, { data: unreadData }] = await Promise.all([
    query.order("created_at", { ascending: false }).limit(100),
    unreadQuery.limit(1000),
  ]);
  const items = (data ?? []) as NotificationEvent[];
  const unreadKinds = (unreadData ?? []).map((n) => n.kind as string);
  const unread = unreadKinds.length;
  const countFor = (kinds: string[]) => unreadKinds.filter((k) => kinds.includes(k)).length;

  const chip = (href: string, label: string, count: number, current: boolean, strong = false) => (
    <Link
      key={label}
      href={href}
      aria-current={current ? "page" : undefined}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-sm transition-colors ${
        current ? "border-stone-900 bg-stone-900 text-white" : "border-stone-200 bg-white text-stone-700 hover:border-stone-400"
      } ${!current && count === 0 ? "text-stone-400" : ""}`}
    >
      {label}
      {count > 0 && (
        <span
          className={`rounded-full px-1.5 text-xs font-semibold ${
            current ? "bg-white/20 text-white" : strong ? "bg-rose-600 text-white" : "bg-stone-100 text-stone-700"
          }`}
        >
          {count}
          <span className="sr-only"> unread</span>
        </span>
      )}
    </Link>
  );

  const emptyText = unreadOnly
    ? active
      ? `Nothing unread in ${active.label}.`
      : "You're all caught up."
    : active
      ? `Nothing in ${active.label} yet.`
      : "You'll see assignments, mentions, new comments, timesheet decisions and budget alerts here.";

  return (
    <>
      <LiveRefresh subs={[{ table: "notification_events", filter: `recipient_id=eq.${me.id}` }]} />
      <PageHeader title="Inbox" subtitle={`${unread} unread · opening a notification marks it read`}>
        <div className="flex items-center gap-2">
          <Link href="/settings" className="btn">Settings</Link>
          {unread > 0 && (
            <form action={markAllRead}>
              <SubmitButton className="btn" pendingText="Marking…">Mark all read</SubmitButton>
            </form>
          )}
        </div>
      </PageHeader>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <nav aria-label="Filter notifications" className="-mx-4 flex min-w-0 flex-1 gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
          {chip(inboxHref(undefined, unreadOnly), "All", unread, !active)}
          {filters.map((f) => chip(inboxHref(f.value, unreadOnly), f.label, countFor(f.kinds), active === f, f.value === "needs_action"))}
        </nav>
        <Link
          href={inboxHref(active?.value, !unreadOnly)}
          role="switch"
          aria-checked={unreadOnly}
          className="inline-flex shrink-0 items-center gap-2 text-sm text-stone-700 hover:text-stone-900"
        >
          <span aria-hidden="true" className={`relative h-5 w-9 rounded-full transition-colors ${unreadOnly ? "bg-stone-900" : "bg-stone-300"}`}>
            <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${unreadOnly ? "translate-x-4" : "translate-x-0.5"}`} />
          </span>
          Unread only
        </Link>
      </div>
      <div className="card overflow-hidden">
        {items.length === 0 ? (
          <Empty>{emptyText}</Empty>
        ) : (
          <ul>
            {items.map((n) => {
              const tag = inboxTag(n.kind, n.summary);
              return (
                <li key={n.id} className={`flex items-start gap-3 border-b border-stone-100 px-4 py-3 sm:items-center ${n.read_at ? "" : "bg-blue-50/50"}`}>
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full sm:mt-0 ${n.read_at ? "bg-transparent" : "bg-blue-700"}`}>
                    {!n.read_at && <span className="sr-only">Unread</span>}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
                    <span className="shrink-0 sm:w-28">
                      <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${tag.tone}`}>{tag.label}</span>
                    </span>
                    {n.task_id || n.timesheet_id || n.project_id ? (
                      <a href={`/inbox/open/${n.id}`} className={`min-w-0 text-sm hover:underline ${n.read_at ? "" : "font-semibold"}`}>{n.summary}</a>
                    ) : (
                      <p className="min-w-0 text-sm font-medium">{n.summary}</p>
                    )}
                  </div>
                  <span className="shrink-0 text-xs text-stone-500">{formatTimestamp(n.created_at)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}
