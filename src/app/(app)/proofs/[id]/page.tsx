import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { deleteProof, renameProof } from "../actions";
import { ConfirmDelete, SubmitButton } from "@/components/client";
import { ProofUpload } from "@/components/proof-upload";
import { ProofDecision } from "@/components/proof-decision";
import { ProofReview, type ReviewComment } from "@/components/proof-review";
import { ProofReviewers, type ReviewerRow } from "@/components/proof-reviewers";
import { ProofGuests, type GuestRow } from "@/components/proof-guests";
import { Flash } from "@/components/ui";
import { getPeople, getTeams, nameOf, sp } from "@/lib/data";
import { formatDate, formatTimestamp } from "@/lib/dates";
import { proofFileUrl } from "@/lib/proof-files";
import { asCategory, proofingOn, proofStatus, sizeLabel, type Proof, type ProofVersion } from "@/lib/proofing";
import { canManageWork } from "@/lib/roles";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type Row = Proof & {
  proof_versions: ProofVersion[];
  task: {
    id: string;
    title: string;
    task_assignees: { profile_id: string }[];
    project: { id: string; name: string; title: string | null; status: string; owner_id: string | null };
  };
};

export default async function ProofPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const me = await requireProfile();
  const supabase = await createClient();
  if (!proofingOn(me.role)) {
    const { data: hidden } = await supabase.from("proofs").select("task_id").eq("id", id).maybeSingle();
    if (!hidden) notFound();
    redirect(`/tasks/${hidden.task_id}?notice=${encodeURIComponent("Proofing isn't turned on for you yet. Ask an Admin.")}`);
  }
  const [{ data }, people] = await Promise.all([
    supabase
      .from("proofs")
      .select("*, proof_versions(*), task:tasks(id, title, task_assignees(profile_id), project:projects(id, name, title, status, owner_id))")
      .eq("id", id)
      .maybeSingle(),
    getPeople(),
  ]);
  if (!data) notFound();
  const teams = await getTeams();
  const proof = data as unknown as Row;
  const versions = [...proof.proof_versions].sort((a, b) => b.number - a.number);
  const wanted = Number.parseInt(sp(query.v) ?? "", 10);
  const version = versions.find((v) => v.number === wanted) ?? versions[0];
  const fileUrl = version ? await proofFileUrl(supabase, version) : null;

  const { data: commentData } = version
    ? await supabase.from("proof_comments").select("*").eq("version_id", version.id).order("created_at")
    : { data: [] };
  const latestId = versions[0]?.id;
  const { data: latestOpen } = latestId
    ? await supabase.from("proof_comments").select("id", { count: "exact" }).eq("version_id", latestId).is("parent_id", null).is("resolved_at", null)
    : { data: [] };
  const [{ data: reviewerData }, { data: decisionData }, { data: projectPeople }, { data: guestData }] = await Promise.all([
    supabase.from("proof_reviewers").select("id, profile_id, approver, focus").eq("proof_id", id).order("created_at"),
    latestId ? supabase.from("proof_decisions").select("profile_id, decision").eq("version_id", latestId) : Promise.resolve({ data: [] }),
    supabase.from("tasks").select("task_assignees(profile_id)").eq("project_id", proof.task.project.id),
    supabase.from("proof_guests").select("id, name, email, company, approver, expires_at, revoked_at, last_seen_at").eq("proof_id", id).order("created_at"),
  ]);
  const guestRaw = (guestData ?? []) as { id: string; name: string; email: string; company: string | null; approver: boolean; expires_at: string; revoked_at: string | null; last_seen_at: string | null }[];
  const guestName = new Map(guestRaw.map((g) => [g.id, `${g.name}${g.company ? ` (${g.company})` : ""}`]));
  const canManage = canManageWork(me.role);
  const project = proof.task.project;
  const closed = project.status === "complete" || project.status === "cancelled";
  const canUpload = !closed && (canManage || proof.task.task_assignees.some((a) => a.profile_id === me.id));
  const status = proofStatus(proof.status);
  const canOverride = !closed && (canManage || project.owner_id === me.id);
  const decisionRows = (decisionData ?? []) as { profile_id: string | null; guest_id: string | null; decision: "approved" | "changes_requested" }[];
  const decisions = new Map(decisionRows.filter((d) => d.profile_id).map((d) => [d.profile_id as string, d.decision]));
  const guestDecisions = new Map(decisionRows.filter((d) => d.guest_id).map((d) => [d.guest_id as string, d.decision]));
  const now = Date.now();
  const guestRows: GuestRow[] = guestRaw.map((g) => ({
    id: g.id,
    name: g.name,
    email: g.email,
    company: g.company,
    approver: g.approver,
    state: g.revoked_at ? "revoked" : new Date(g.expires_at).getTime() < now ? "expired" : "active",
    expires: formatDate(g.expires_at.slice(0, 10)),
    lastSeen: g.last_seen_at ? formatTimestamp(g.last_seen_at) : null,
    decision: guestDecisions.get(g.id) ?? null,
  }));
  const reviewerRows: ReviewerRow[] = ((reviewerData ?? []) as { id: string; profile_id: string; approver: boolean; focus: string | null }[]).map((r) => ({
    id: r.id,
    profileId: r.profile_id,
    name: r.profile_id === me.id ? "You" : nameOf(people, r.profile_id),
    approver: r.approver,
    focus: asCategory(r.focus),
    decision: decisions.get(r.profile_id) ?? null,
  }));
  const myFocus = reviewerRows.find((r) => r.profileId === me.id)?.focus ?? "general";
  const amApprover = reviewerRows.some((r) => r.profileId === me.id && r.approver);
  const canDecide = !closed && (canOverride || amApprover);
  const onProject = new Set<string>([
    ...((projectPeople ?? []) as { task_assignees: { profile_id: string }[] }[]).flatMap((t) => t.task_assignees.map((a) => a.profile_id)),
    ...(project.owner_id ? [project.owner_id] : []),
  ]);
  const canManageReviewers = !closed && (canManage || project.owner_id === me.id || proof.created_by === me.id || proof.task.task_assignees.some((a) => a.profile_id === me.id));
  const canComment = canManageReviewers || canManage || onProject.has(me.id) || reviewerRows.some((r) => r.profileId === me.id);
  const comments: ReviewComment[] = (
    (commentData ?? []) as { id: string; parent_id: string | null; author_id: string | null; guest_id: string | null; internal: boolean; body: string; page: number | null; x: number | null; y: number | null; w: number | null; h: number | null; style: "box" | "highlight"; pin: number | null; resolved_at: string | null; created_at: string; at_seconds: number | null; category: string }[]
  ).map((c) => ({
    id: c.id,
    parent_id: c.parent_id,
    author: c.guest_id ? (guestName.get(c.guest_id) ?? "Guest") : c.author_id === me.id ? "You" : nameOf(people, c.author_id ?? ""),
    mine: !!c.author_id && c.author_id === me.id,
    guest: !!c.guest_id,
    internal: !!c.internal,
    body: c.body,
    page: c.page,
    x: c.x == null ? null : Number(c.x),
    y: c.y == null ? null : Number(c.y),
    w: c.w == null ? null : Number(c.w),
    h: c.h == null ? null : Number(c.h),
    style: c.style === "highlight" ? "highlight" : "box",
    pin: c.pin,
    resolved: !!c.resolved_at,
    when: formatTimestamp(c.created_at),
    at: c.at_seconds == null ? null : Number(c.at_seconds),
    category: asCategory(c.category) ?? "general",
  }));
  const here = `/proofs/${id}`;
  const shownAt = version ? versions.indexOf(version) : 0;
  const [newer, older] = shownAt < versions.length - 1 ? [versions[shownAt], versions[shownAt + 1]] : [versions[shownAt - 1], versions[shownAt]];
  const compareHref = newer && older ? `${here}/compare?a=${older.number}&b=${newer.number}` : here;

  return (
    <>
      <p className="mb-2 text-sm text-stone-500">
        <Link href={`/projects/${project.id}`} className="hover:underline">{project.title || project.name}</Link>
        {" · "}
        <Link href={`/tasks/${proof.task.id}`} className="hover:underline">{proof.task.title}</Link>
        {" · Proofs"}
      </p>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{proof.title}</h1>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${status.tone}`}>{status.label}</span>
        {proof.decided_at && (
          <span className="text-xs text-stone-500">
            by {(proof as unknown as { decided_guest_id: string | null }).decided_guest_id
              ? `${guestName.get((proof as unknown as { decided_guest_id: string }).decided_guest_id) ?? "a guest"} (guest)`
              : nameOf(people, proof.decided_by ?? "")}{" "}
            on {formatDate(proof.decided_at.slice(0, 10))}
          </span>
        )}
      </div>
      <Flash error={sp(query.error)} notice={sp(query.notice)} />

      <div className="space-y-6">
        <section className="card min-w-0 overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 px-4 py-3">
            <span className="text-sm font-semibold">Version</span>
            <nav aria-label="Versions" className="flex flex-wrap gap-1">
              {versions.map((v) => (
                <Link
                  key={v.id}
                  href={v.number === versions[0].number ? here : `${here}?v=${v.number}`}
                  aria-current={v.id === version?.id ? "page" : undefined}
                  className={`rounded-md px-2.5 py-1 text-sm font-medium ${v.id === version?.id ? "bg-stone-900 text-white" : "text-stone-600 hover:bg-stone-100"}`}
                >
                  v{v.number}
                  {v.number === versions[0].number && <span className="ml-1 text-xs opacity-70">latest</span>}
                </Link>
              ))}
            </nav>
            {versions.length > 1 && (
              <Link
                href={compareHref}
                className="rounded-md border border-stone-300 px-2.5 py-1 text-sm font-medium text-stone-700 hover:bg-stone-50"
              >
                Compare side by side
              </Link>
            )}
            {version && (
              <span className="ml-auto text-xs text-stone-500">
                <span title={version.dropbox_path ?? undefined}>{version.file_name}</span>
                {version.dropbox_rev ? " (Dropbox)" : ""} · {sizeLabel(version.size_bytes)} · {nameOf(people, version.created_by ?? "")}, {formatDate(version.created_at.slice(0, 10))}
              </span>
            )}
          </div>
          {version && fileUrl ? (
            <ProofReview
              key={version.id}
              versionId={version.id}
              url={fileUrl}
              mime={version.mime_type}
              fileName={version.file_name}
              comments={comments}
              canDeleteAny={canManage}
              latest={version.id === latestId}
              canComment={canComment}
              people={people.filter((p) => p.active && p.id !== me.id).map((p) => ({ id: p.id, name: p.full_name, email: p.email }))}
              teams={teams.filter((t) => t.active).map((t) => ({ id: t.id, name: t.name, memberIds: t.member_ids }))}
              canInternal={guestRows.length > 0}
              defaultCategory={myFocus}
            />
          ) : (
            <p className="p-6 text-sm text-stone-500">
              {!version
                ? "This proof has no file yet."
                : version.dropbox_rev
                  ? "This file couldn't be loaded from Dropbox. Check that Dropbox is still connected on the Admin page, then refresh."
                  : "The file couldn't be loaded. Refresh the page to try again."}
            </p>
          )}
        </section>

        <div className="grid gap-6 md:grid-cols-3">
          <section className="card p-4">
            <h2 className="mb-1 text-sm font-semibold">Reviewers</h2>
            <p className="mb-3 text-xs text-stone-500">Reviewers comment. Reviewers &amp; Approvers also decide on the latest version. A focus (Audio, Visual…) is the default category for their comments.</p>
            <ProofReviewers
              proofId={proof.id}
              reviewers={reviewerRows}
              people={people.filter((p) => p.active).map((p) => ({ id: p.id, name: p.full_name, onProject: onProject.has(p.id) }))}
              rule={(proof as unknown as { decision_rule: "all" | "any" }).decision_rule ?? "all"}
              canManage={canManageReviewers}
              needsSignoff={(proof as unknown as { needs_signoff: boolean }).needs_signoff ?? false}
            />
          </section>
          {(canOverride || guestRows.length > 0) && (
            <section className="card p-4">
              <h2 className="mb-1 text-sm font-semibold">Guests</h2>
              <p className="mb-3 text-xs text-stone-500">
                People outside Augustine review from a private link, without a Workhub account. They see the latest version and comments not marked Internal.
              </p>
              <ProofGuests proofId={proof.id} guests={guestRows} canManage={canOverride} />
            </section>
          )}
          {canDecide && (
            <section className="card p-4">
              <h2 className="mb-1 text-sm font-semibold">{amApprover ? "Your decision" : "Decision"}</h2>
              <p className="mb-3 text-xs text-stone-500">
                {proof.status === "ready_for_signoff" && canOverride
                  ? "The approvers have approved. Your sign-off gives the final approval."
                  : amApprover
                    ? "Your decision on the latest version. The proof's status follows the decision rule."
                    : "As Admin or project owner, your decision sets the status directly. A new version sets it back to In review."}
              </p>
              <ProofDecision
                proofId={proof.id}
                status={proof.status}
                current={amApprover ? (decisions.get(me.id) ?? null) : proof.status}
                canReset={canOverride}
                openComments={(latestOpen ?? []).length}
              />
            </section>
          )}
          {canUpload && (
            <section className="card p-4">
              <h2 className="mb-1 text-sm font-semibold">Add a new version</h2>
              <p className="mb-3 text-xs text-stone-500">Earlier versions and their comments are kept. A new version sets the proof back to In review.</p>
              <ProofUpload taskId={proof.task.id} proofId={proof.id} />
            </section>
          )}
          {canUpload && (
            <section className="card p-4">
              <h2 className="mb-3 text-sm font-semibold">Proof details</h2>
              <form action={renameProof} className="flex items-end gap-2">
                <input type="hidden" name="id" value={proof.id} />
                <div className="flex-1">
                  <label className="label" htmlFor="proof_title">Name</label>
                  <input id="proof_title" name="title" defaultValue={proof.title} required className="input w-full" />
                </div>
                <SubmitButton className="btn">Save</SubmitButton>
              </form>
              {canManage && (
                <form action={deleteProof} className="mt-4 border-t border-stone-100 pt-3">
                  <input type="hidden" name="id" value={proof.id} />
                  <ConfirmDelete question={`Delete “${proof.title}” with all ${versions.length} version${versions.length === 1 ? "" : "s"} and comments? This can't be undone.`}>
                    Delete proof
                  </ConfirmDelete>
                </form>
              )}
            </section>
          )}
        </div>
      </div>
    </>
  );
}
