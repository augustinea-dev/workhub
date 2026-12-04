import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ProofCompare, type CompareSide } from "@/components/proof-compare";
import type { ReviewComment } from "@/components/proof-review";
import { getPeople, nameOf, sp } from "@/lib/data";
import { formatDate, formatTimestamp } from "@/lib/dates";
import { proofFileUrl } from "@/lib/proof-files";
import { asCategory, proofingOn, proofStatus, type Proof, type ProofVersion } from "@/lib/proofing";
import { requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";

type CommentRow = {
  id: string;
  parent_id: string | null;
  author_id: string | null;
  guest_id: string | null;
  internal: boolean;
  body: string;
  page: number | null;
  x: number | null;
  y: number | null;
  w: number | null;
  h: number | null;
  style: string;
  pin: number | null;
  resolved_at: string | null;
  created_at: string;
  at_seconds: number | null;
  category: string;
  version_id: string;
  guest: { name: string; company: string | null } | null;
};

export default async function CompareProofPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const me = await requireProfile();
  if (!proofingOn(me.role)) redirect(`/proofs/${id}`);
  const supabase = await createClient();
  const [{ data }, people] = await Promise.all([
    supabase.from("proofs").select("*, proof_versions(*), task:tasks(id, title, project:projects(title, name))").eq("id", id).maybeSingle(),
    getPeople(),
  ]);
  if (!data) notFound();
  const proof = data as unknown as Proof & { proof_versions: ProofVersion[]; task: { id: string; title: string; project: { title: string | null; name: string } } };
  const versions = [...proof.proof_versions].sort((a, b) => b.number - a.number);
  if (versions.length < 2) redirect(`/proofs/${id}`);

  const pick = (key: string, fallback: ProofVersion) => versions.find((v) => v.number === Number.parseInt(sp(query[key]) ?? "", 10)) ?? fallback;
  const right = pick("b", versions[0]);
  const left = pick("a", versions.find((v) => v.id !== right.id) ?? versions[1]);

  const [leftUrl, rightUrl, { data: commentData }] = await Promise.all([
    proofFileUrl(supabase, left),
    proofFileUrl(supabase, right),
    supabase
      .from("proof_comments")
      .select("id, parent_id, author_id, guest_id, internal, body, page, x, y, w, h, style, pin, resolved_at, created_at, at_seconds, category, version_id, guest:proof_guests(name, company)")
      .in("version_id", [left.id, right.id])
      .order("created_at"),
  ]);

  const toComment = (c: CommentRow): ReviewComment => ({
    id: c.id,
    parent_id: c.parent_id,
    author: c.guest_id ? `${c.guest?.name ?? "Guest"}${c.guest?.company ? ` (${c.guest.company})` : ""}` : c.author_id === me.id ? "You" : nameOf(people, c.author_id ?? ""),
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
  });
  const rows = (commentData ?? []) as unknown as CommentRow[];
  const side = (v: ProofVersion, url: string | null): CompareSide => ({
    number: v.number,
    url,
    mime: v.mime_type,
    fileName: v.file_name,
    label: `v${v.number}${v.id === versions[0].id ? " (latest)" : ""} · ${nameOf(people, v.created_by ?? "")}, ${formatDate(v.created_at.slice(0, 10))}`,
    comments: rows.filter((c) => c.version_id === v.id).map(toComment),
  });
  const status = proofStatus(proof.status);

  return (
    <div className="mx-auto max-w-[110rem]">
      <p className="mb-1 text-sm text-stone-500">
        {proof.task.project.title ?? proof.task.project.name} ·{" "}
        <Link href={`/tasks/${proof.task.id}`} className="hover:underline">{proof.task.title}</Link> ·{" "}
        <Link href={`/proofs/${id}`} className="hover:underline">Proof</Link>
      </p>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{proof.title}</h1>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${status.tone}`}>{status.label}</span>
        <span className="text-sm text-stone-500">Side by side</span>
        <Link href={`/proofs/${id}?v=${right.number}`} className="ml-auto text-sm font-medium text-blue-700 hover:underline">Back to the proof</Link>
      </div>
      <ProofCompare
        key={`${left.id}-${right.id}`}
        proofId={id}
        versions={versions.map((v) => ({ number: v.number, latest: v.id === versions[0].id }))}
        left={side(left, leftUrl)}
        right={side(right, rightUrl)}
      />
    </div>
  );
}
