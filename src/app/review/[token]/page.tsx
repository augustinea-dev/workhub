import type { Metadata } from "next";
import { GuestDecision } from "@/components/guest-decision";
import { ProofReview, type ReviewComment } from "@/components/proof-review";
import { formatTimestamp } from "@/lib/dates";
import { guestFromToken, guestMentionPeople } from "@/lib/proof-guests";
import { proofFileUrl } from "@/lib/proof-files";
import { asCategory, proofStatus, type ProofStatus } from "@/lib/proofing";
import { createServiceClient } from "@/lib/supabase/service";
import { guestAddComment, guestDecide, guestReply } from "../actions";

export const metadata: Metadata = { title: "Proof review · Augustine", robots: { index: false, follow: false } };

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-stone-50">
      <header className="border-b border-stone-200 bg-white px-4 py-3 sm:px-6">
        <p className="text-sm font-semibold text-stone-900">Augustine · Proof review</p>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}

export default async function GuestReviewPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const access = await guestFromToken(token);
  const db = createServiceClient();
  if (!access || !db) {
    return (
      <Shell>
        <div className="card mx-auto max-w-lg p-6 text-center">
          <h1 className="text-lg font-semibold">This review link isn&apos;t working</h1>
          <p className="mt-2 text-sm text-stone-600">It may have expired or been turned off. Ask your Augustine contact for a new link.</p>
        </div>
      </Shell>
    );
  }
  const { guest, proofId, closed } = access;
  const [{ data: proof }, { data: version }] = await Promise.all([
    db.from("proofs").select("title, status, task:tasks(project:projects(title, name, company:companies(name)))").eq("id", proofId).maybeSingle(),
    db.from("proof_versions").select("id, number, storage_path, dropbox_rev, file_name, mime_type").eq("proof_id", proofId).order("number", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (!proof || !version) {
    return (
      <Shell>
        <p className="text-sm text-stone-600">This proof has no file yet.</p>
      </Shell>
    );
  }
  const [fileUrl, { data: commentData }, { data: mine }, people] = await Promise.all([
    proofFileUrl(db, version),
    db
      .from("proof_comments")
      .select("id, parent_id, author_id, guest_id, body, page, x, y, w, h, style, pin, resolved_at, created_at, at_seconds, category, author:profiles!proof_comments_author_id_fkey(full_name), guest:proof_guests(name, company)")
      .eq("version_id", version.id)
      .eq("internal", false)
      .order("created_at"),
    db.from("proof_decisions").select("decision").eq("version_id", version.id).eq("guest_id", guest.id).maybeSingle(),
    closed ? Promise.resolve([]) : guestMentionPeople(proofId),
  ]);
  const seen = guest.last_seen_at ? new Date(guest.last_seen_at).getTime() : 0;
  await db.from("proof_guests").update({ last_seen_at: new Date().toISOString() }).eq("id", guest.id);
  if (Date.now() - seen > 30 * 60 * 1000) {
    await db.from("proof_guest_log").insert({ guest_id: guest.id, proof_id: proofId, action: "viewed", version_id: version.id });
  }

  type Row = {
    id: string; parent_id: string | null; author_id: string | null; guest_id: string | null; body: string; page: number | null;
    x: number | null; y: number | null; w: number | null; h: number | null; style: string; pin: number | null; resolved_at: string | null;
    created_at: string; at_seconds: number | null; category: string; author: { full_name: string } | null; guest: { name: string; company: string | null } | null;
  };
  const comments: ReviewComment[] = ((commentData ?? []) as unknown as Row[]).map((c) => ({
    id: c.id,
    parent_id: c.parent_id,
    author: c.guest_id ? (c.guest_id === guest.id ? "You" : `${c.guest?.name ?? "Guest"}${c.guest?.company ? ` (${c.guest.company})` : ""}`) : `${c.author?.full_name ?? "Augustine"} (Augustine)`,
    mine: c.guest_id === guest.id,
    body: c.body,
    page: c.page,
    x: c.x == null ? null : Number(c.x),
    y: c.y == null ? null : Number(c.y),
    w: c.w == null ? null : Number(c.w),
    h: c.h == null ? null : Number(c.h),
    style: c.style === "highlight" ? "highlight" : "box",
    internal: false,
    guest: !!c.guest_id,
    pin: c.pin,
    resolved: !!c.resolved_at,
    when: formatTimestamp(c.created_at),
    at: c.at_seconds == null ? null : Number(c.at_seconds),
    category: asCategory(c.category) ?? "general",
  }));
  const project = (proof.task as unknown as { project: { title: string | null; name: string; company: { name: string } | null } }).project;
  const status = proofStatus(proof.status as ProofStatus);

  return (
    <Shell>
      <p className="mb-1 text-sm text-stone-500">
        {project.company?.name ? `${project.company.name} · ` : ""}
        {project.title || project.name}
      </p>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{proof.title}</h1>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${status.tone}`}>{status.label}</span>
        <span className="text-xs text-stone-500">Version {version.number} · reviewing as {guest.name}</span>
      </div>
      <section className="card min-w-0 overflow-hidden">
        {fileUrl ? (
          <ProofReview
            versionId={version.id}
            url={fileUrl}
            mime={version.mime_type}
            fileName={version.file_name}
            comments={comments}
            canDeleteAny={false}
            latest
            canComment={!closed}
            people={people}
            teams={[]}
            actions={{ add: guestAddComment.bind(null, token), reply: guestReply.bind(null, token) }}
          />
        ) : (
          <p className="p-6 text-sm text-stone-500">The file couldn&apos;t be loaded. Refresh the page to try again.</p>
        )}
      </section>
      {guest.approver && !closed && (
        <section className="card mt-6 max-w-xl p-4">
          <h2 className="mb-1 text-sm font-semibold">Your decision</h2>
          <p className="mb-3 text-xs text-stone-500">Approve this version, or request changes. Add comments on the proof to explain what should change.</p>
          <GuestDecision decide={guestDecide.bind(null, token)} current={(mine?.decision as "approved" | "changes_requested" | undefined) ?? null} />
        </section>
      )}
    </Shell>
  );
}
