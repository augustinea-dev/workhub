"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addProofComment, deleteProofComment, replyProofComment, resolveProofComment, setProofCommentCategory } from "@/app/(app)/proofs/actions";
import type { MentionPerson, MentionTeam } from "@/components/mention-composer";
import { MentionTextarea, type MentionValue } from "@/components/mention-textarea";
import { ProofViewer } from "@/components/proof-viewer";
import { COMMENT_CATEGORIES, categoryInfo, isVideo, timeLabel, type CommentCategory } from "@/lib/proofing";

export type ReviewComment = {
  id: string;
  parent_id: string | null;
  author: string;
  mine: boolean;
  body: string;
  page: number | null;
  x: number | null;
  y: number | null;
  w: number | null;
  h: number | null;
  style: "box" | "highlight";
  internal: boolean;
  guest: boolean;
  pin: number | null;
  resolved: boolean;
  when: string;
  at?: number | null;
  category: CommentCategory;
};

type Draft = { page: number; x: number; y: number; w?: number; h?: number; at?: number };
type Mark = "box" | "highlight";

const EMPTY: MentionValue = { text: "", mentions: [] };

type Done = { error?: string };
export type ReviewActions = {
  add: (
    page: number,
    x: number,
    y: number,
    body: string,
    box?: { w: number; h: number; style?: Mark },
    mentions?: string[],
    internal?: boolean,
    at?: number | null,
    category?: CommentCategory,
  ) => Promise<Done>;
  reply: (parentId: string, body: string, mentions?: string[]) => Promise<Done>;
  resolve?: (id: string, resolved: boolean) => Promise<Done>;
  remove?: (id: string) => Promise<Done>;
  retag?: (id: string, category: CommentCategory) => Promise<Done>;
};

export function ProofReview({
  versionId,
  url,
  mime,
  fileName,
  comments,
  canDeleteAny,
  latest,
  canComment,
  people,
  teams,
  actions,
  canInternal = false,
  defaultCategory = "general",
}: {
  versionId: string;
  url: string;
  mime: string;
  fileName: string;
  comments: ReviewComment[];
  canDeleteAny: boolean;
  latest: boolean;
  canComment: boolean;
  people: MentionPerson[];
  teams: MentionTeam[];
  actions?: ReviewActions;
  canInternal?: boolean;
  defaultCategory?: CommentCategory;
}) {
  const api: ReviewActions = actions ?? {
    add: (page, x, y, body, box, mentions, internal, at, category) => addProofComment(versionId, page, x, y, body, box, mentions, internal, at, category),
    reply: (parentId, body, mentions) => replyProofComment(versionId, parentId, body, mentions),
    resolve: (id, resolved) => resolveProofComment(id, resolved),
    remove: (id) => deleteProofComment(id),
    retag: (id, category) => setProofCommentCategory(id, category),
  };
  const [internal, setInternal] = useState(false);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [text, setText] = useState<MentionValue>(EMPTY);
  const [mark, setMark] = useState<Mark>("highlight");
  const [category, setCategory] = useState<CommentCategory>(defaultCategory);
  const [filter, setFilter] = useState<CommentCategory | "all">("all");
  const [selected, setSelected] = useState<string | null>(null);
  const [showResolved, setShowResolved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const video = isVideo(mime);
  const [time, setTime] = useState(0);
  const [seek, setSeek] = useState<{ t: number; key: number } | null>(null);

  const pins = comments.filter((c) => !c.parent_id).sort((a, b) => (a.pin ?? 0) - (b.pin ?? 0));
  const replies = (id: string) => comments.filter((c) => c.parent_id === id);
  const visible = pins.filter((p) => showResolved || !p.resolved || p.id === selected);
  const shown = visible.filter((p) => filter === "all" || p.category === filter || p.id === selected);
  const openCount = pins.filter((p) => !p.resolved).length;
  const chips = COMMENT_CATEGORIES.filter((c) => c.value === filter || visible.some((p) => p.category === c.value));
  const openIn = (c: CommentCategory) => pins.filter((p) => !p.resolved && p.category === c).length;

  const run = (fn: () => Promise<{ error?: string }>, after?: () => void) =>
    start(async () => {
      setError(null);
      const res = await fn();
      if (res.error) return setError(res.error);
      after?.();
      router.refresh();
    });

  const nearNow = (p: ReviewComment) => !video || p.id === selected || (p.at != null && Math.abs(p.at - time) < 0.75);

  const select = (id: string) => {
    setSelected(id);
    const at = pins.find((p) => p.id === id)?.at;
    if (video && at != null) setSeek({ t: at, key: Date.now() });
    document.querySelector(`[data-pin-id="${id}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const overlay = (page: number) => (
    <>
      {shown
        .filter((p) => p.page === page && nearNow(p))
        .map((p) => (
          <div key={p.id} className="contents">
          {p.w != null && p.h != null && (
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute z-[5] ${
                p.style === "highlight"
                  ? `mix-blend-multiply ${p.resolved ? "bg-stone-300/40" : "bg-yellow-300/60"}`
                  : `border-2 ${p.resolved ? "border-stone-400 bg-stone-400/10" : "border-sky-600 bg-sky-400/15"}`
              } ${selected === p.id ? "ring-2 ring-sky-300" : ""}`}
              style={{ left: `${(p.x ?? 0) * 100}%`, top: `${(p.y ?? 0) * 100}%`, width: `${p.w * 100}%`, height: `${p.h * 100}%` }}
            />
          )}
          <button
            type="button"
            data-proof-pin
            data-pin-id={p.id}
            onClick={() => {
              setSelected(p.id);
              document.getElementById(`comment-${p.id}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
            }}
            aria-label={`Comment ${p.pin}`}
            className={`absolute z-10 grid h-7 w-7 -translate-x-1/2 -translate-y-full place-items-center rounded-full rounded-bl-none border-2 border-white text-xs font-bold text-white shadow-md transition-transform hover:scale-110 ${
              p.resolved ? "bg-stone-400" : "bg-sky-600"
            } ${selected === p.id ? "scale-110 ring-2 ring-sky-300" : ""}`}
            style={{ left: `${(p.x ?? 0) * 100}%`, top: `${(p.y ?? 0) * 100}%` }}
          >
            {p.pin}
          </button>
          </div>
        ))}
      {draft?.page === page && draft.w != null && draft.h != null && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute z-[15] ${mark === "highlight" ? "bg-yellow-300/60 mix-blend-multiply" : "border-2 border-dashed border-amber-500 bg-amber-300/20"}`}
          style={{ left: `${draft.x * 100}%`, top: `${draft.y * 100}%`, width: `${draft.w * 100}%`, height: `${draft.h * 100}%` }}
        />
      )}
      {draft?.page === page && (
        <div data-proof-pin className="absolute z-20" style={{ left: `${draft.x * 100}%`, top: `${draft.y * 100}%` }}>
          <span className="absolute grid h-7 w-7 -translate-x-1/2 -translate-y-full place-items-center rounded-full rounded-bl-none border-2 border-white bg-amber-500 text-xs font-bold text-white shadow-md">
            +
          </span>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run(
                () =>
                  api.add(
                    draft.page,
                    draft.x,
                    draft.y,
                    text.text,
                    draft.w && draft.h ? { w: draft.w, h: draft.h, style: mark } : undefined,
                    text.mentions,
                    canInternal && internal,
                    video ? (draft.at ?? time) : null,
                    category,
                  ),
                () => {
                  setDraft(null);
                  setText(EMPTY);
                },
              );
            }}
            className={`absolute top-2 w-72 rounded-lg border border-stone-200 bg-white p-3 shadow-lg ${draft.x > 0.6 ? "right-0" : "left-0"}`}
          >
            <label className="label" htmlFor="pin-text">Comment</label>
            <MentionTextarea
              id="pin-text"
              autoFocus
              value={text}
              onChange={setText}
              people={people}
              teams={teams}
              label="Comment"
              placeholder="What should change here? Type @ to mention someone."
              onKeyDown={(e) => {
                if (e.key === "Escape") setDraft(null);
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) e.currentTarget.form?.requestSubmit();
              }}
            />
            <label className="mt-2 flex items-center gap-2 text-xs text-stone-600">
              Category
              <select value={category} onChange={(e) => setCategory(e.target.value as CommentCategory)} className="input py-1 text-xs">
                {COMMENT_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
            </label>
            {canInternal && (
              <label className="mt-2 flex items-center gap-1.5 text-xs text-stone-600">
                <input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} />
                Internal (hidden from guests)
              </label>
            )}
            <div className="mt-2 flex items-center gap-2">
              <button type="submit" disabled={pending || !text.text.trim()} className="btn-primary px-3 py-1.5 text-sm disabled:opacity-50">
                {pending ? "Saving…" : "Add comment"}
              </button>
              <button type="button" onClick={() => setDraft(null)} className="btn px-3 py-1.5 text-sm">Cancel</button>
            </div>
          </form>
        </div>
      )}
    </>
  );

  return (
    <div className="grid min-w-0 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0 border-stone-200 lg:border-r">
        <ProofViewer
          url={url}
          fileKey={versionId}
          mime={mime}
          fileName={fileName}
          overlay={overlay}
          onTime={video ? setTime : undefined}
          seek={seek}
          markers={video ? shown.filter((p) => p.at != null).map((p) => ({ id: p.id, t: p.at!, pin: p.pin, resolved: p.resolved })) : undefined}
          onMarker={(id) => {
            select(id);
            document.getElementById(`comment-${id}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
          }}
          onPageClick={
            canComment
              ? (page, x, y, w, h) => {
                  setSelected(null);
                  setDraft({ page, x, y, w, h, at: video ? time : undefined });
                  setText(EMPTY);
                  setCategory(filter === "all" ? defaultCategory : filter);
                }
              : undefined
          }
        />
      </div>
      <aside className="flex max-h-[calc(100vh-11rem)] min-w-0 flex-col">
        <div className="border-b border-stone-200 px-4 py-3">
          <p className="text-sm font-semibold">
            Comments <span className="font-normal text-stone-400">· {openCount} open</span>
          </p>
          <p className="mt-0.5 text-xs text-stone-500">
            {!canComment
              ? "Only people on this project can comment."
              : latest
                ? video
                  ? "Pause on a frame, then click to pin a comment or drag across an area to mark it."
                  : "Click to pin a comment, or drag across an area to mark it."
                : "This is an earlier version. Comments here stay with it."}
          </p>
          {canComment && (
            <div className="mt-2 flex items-center gap-2 text-xs text-stone-600" role="group" aria-label="Drag marks an area as">
              <span>Drag to</span>
              {(["highlight", "box"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMark(m)}
                  aria-pressed={mark === m}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-medium ${mark === m ? "bg-stone-900 text-white" : "border border-stone-300 hover:bg-stone-50"}`}
                >
                  <span aria-hidden="true" className={`h-2.5 w-3.5 rounded-sm ${m === "highlight" ? "bg-yellow-300" : "border-2 border-sky-600"}`} />
                  {m === "highlight" ? "Highlight" : "Outline"}
                </button>
              ))}
            </div>
          )}
          {chips.length > 1 && (
            <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Show comments by category">
              <button
                type="button"
                onClick={() => setFilter("all")}
                aria-pressed={filter === "all"}
                className={`rounded-full px-2 py-0.5 text-xs font-medium ${filter === "all" ? "bg-stone-900 text-white" : "border border-stone-300 text-stone-700 hover:bg-stone-50"}`}
              >
                All {openCount}
              </button>
              {chips.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  onClick={() => setFilter(filter === c.value ? "all" : c.value)}
                  aria-pressed={filter === c.value}
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${filter === c.value ? "bg-stone-900 text-white" : "border border-stone-300 text-stone-700 hover:bg-stone-50"}`}
                >
                  <span aria-hidden="true" className={`h-2 w-2 rounded-full ${c.dot}`} />
                  {c.label} {openIn(c.value)}
                </button>
              ))}
            </div>
          )}
          {pins.some((p) => p.resolved) && (
            <label className="mt-2 flex items-center gap-2 text-xs text-stone-600">
              <input type="checkbox" checked={showResolved} onChange={(e) => setShowResolved(e.target.checked)} />
              Show resolved ({pins.filter((p) => p.resolved).length})
            </label>
          )}
          {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
        </div>
        <ol className="flex-1 overflow-y-auto">
          {shown.length === 0 && (
            <li className="px-4 py-6 text-center text-sm text-stone-500">
              {!pins.length ? "No comments yet." : filter !== "all" && visible.length ? `No ${categoryInfo(filter).label} comments here.` : "All comments are resolved."}
            </li>
          )}
          {shown.map((p) => (
            <li
              key={p.id}
              id={`comment-${p.id}`}
              className={`border-b border-stone-100 px-4 py-3 ${selected === p.id ? "bg-blue-50" : ""} ${p.resolved ? "opacity-70" : ""}`}
            >
              <div className="flex items-start gap-2">
                <button
                  type="button"
                  onClick={() => select(p.id)}
                  aria-label={`Show comment ${p.pin} on the proof`}
                  className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold text-white ${p.resolved ? "bg-stone-400" : "bg-sky-600"}`}
                >
                  {p.pin}
                </button>
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-stone-500">
                    <span className="font-medium text-stone-800">{p.author}</span> · {p.when} · {video ? (p.at != null ? `at ${timeLabel(p.at)}` : "video") : `page ${p.page}`}
                    {p.guest && <span className="ml-1 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-900">Guest</span>}
                    {p.internal && <span className="ml-1 rounded bg-stone-200 px-1.5 py-0.5 text-[10px] font-semibold text-stone-700">Internal</span>}
                  </p>
                  <CategoryTag
                    value={p.category}
                    onChange={api.retag && (p.mine || canDeleteAny) ? (c) => run(() => api.retag!(p.id, c)) : undefined}
                    disabled={pending}
                  />
                  <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-stone-900">{p.body}</p>
                  {replies(p.id).map((r) => (
                    <div key={r.id} className="mt-2 border-l-2 border-stone-200 pl-2">
                      <p className="text-xs text-stone-500">
                        <span className="font-medium text-stone-800">{r.author}</span> · {r.when}
                        {r.guest && <span className="ml-1 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-semibold text-sky-900">Guest</span>}
                      </p>
                      <p className="whitespace-pre-wrap break-words text-sm text-stone-800">{r.body}</p>
                      {api.remove && (r.mine || canDeleteAny) && (
                        <button type="button" onClick={() => run(() => api.remove!(r.id))} className="text-xs text-stone-500 hover:text-red-700">
                          Delete
                        </button>
                      )}
                    </div>
                  ))}
                  {canComment && (
                    <ReplyBox
                      people={people}
                      teams={teams}
                      onSend={(v, done) => run(() => api.reply(p.id, v.text, v.mentions), done)}
                      pending={pending}
                    />
                  )}
                  <div className="mt-1 flex gap-3 text-xs">
                    {api.resolve && (
                      <button type="button" onClick={() => run(() => api.resolve!(p.id, !p.resolved))} className="font-medium text-blue-700 hover:underline">
                        {p.resolved ? "Reopen" : "Resolve"}
                      </button>
                    )}
                    {api.remove && (p.mine || canDeleteAny) && (
                      <button type="button" onClick={() => run(() => api.remove!(p.id))} className="text-stone-500 hover:text-red-700">
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ol>
      </aside>
    </div>
  );
}

function CategoryTag({ value, onChange, disabled }: { value: CommentCategory; onChange?: (c: CommentCategory) => void; disabled?: boolean }) {
  const info = categoryInfo(value);
  if (!onChange) return <span className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[10px] font-semibold ${info.tone}`}>{info.label}</span>;
  return (
    <select
      aria-label="Comment category"
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as CommentCategory)}
      className={`mt-1 cursor-pointer rounded border-0 py-0.5 pl-1.5 pr-6 text-[10px] font-semibold ${info.tone}`}
    >
      {COMMENT_CATEGORIES.map((c) => (
        <option key={c.value} value={c.value}>{c.label}</option>
      ))}
    </select>
  );
}

function ReplyBox({
  onSend,
  pending,
  people,
  teams,
}: {
  onSend: (v: MentionValue, done: () => void) => void;
  pending: boolean;
  people: MentionPerson[];
  teams: MentionTeam[];
}) {
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState<MentionValue>(EMPTY);
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-1 text-xs font-medium text-stone-600 hover:text-stone-900">
        Reply
      </button>
    );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSend(body, () => {
          setBody(EMPTY);
          setOpen(false);
        });
      }}
      className="mt-2"
    >
      <MentionTextarea autoFocus rows={2} value={body} onChange={setBody} people={people} teams={teams} label="Reply" className="input w-full text-sm" />
      <div className="mt-1 flex gap-2">
        <button type="submit" disabled={pending || !body.text.trim()} className="btn-primary px-2.5 py-1 text-xs disabled:opacity-50">Reply</button>
        <button type="button" onClick={() => setOpen(false)} className="btn px-2.5 py-1 text-xs">Cancel</button>
      </div>
    </form>
  );
}
