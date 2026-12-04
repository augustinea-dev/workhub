"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ReviewComment } from "@/components/proof-review";
import { ProofViewer } from "@/components/proof-viewer";
import { categoryInfo, isVideo, timeLabel } from "@/lib/proofing";

export type CompareSide = {
  number: number;
  url: string | null;
  mime: string;
  fileName: string;
  label: string;
  comments: ReviewComment[];
};

type Which = "left" | "right";

export function ProofCompare({
  proofId,
  versions,
  left,
  right,
}: {
  proofId: string;
  versions: { number: number; latest: boolean }[];
  left: CompareSide;
  right: CompareSide;
}) {
  const router = useRouter();
  const go = (a: number, b: number) => router.push(`/proofs/${proofId}/compare?a=${a}&b=${b}`);
  const bothVideo = isVideo(left.mime) && isVideo(right.mime) && !!left.url && !!right.url;
  const bothStill = !isVideo(left.mime) && !isVideo(right.mime);

  const picker = (which: Which) => {
    const current = which === "left" ? left.number : right.number;
    const other = which === "left" ? right.number : left.number;
    return (
      <label className="flex items-center gap-2 text-sm">
        <span className="font-medium">{which === "left" ? "Left" : "Right"}</span>
        <select
          value={current}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (which === "left") go(n, n === other ? current : other);
            else go(n === other ? current : other, n);
          }}
          className="input py-1 text-sm"
        >
          {versions.map((v) => (
            <option key={v.number} value={v.number}>
              v{v.number}
              {v.latest ? " (latest)" : ""}
            </option>
          ))}
        </select>
      </label>
    );
  };

  return (
    <div className="space-y-3">
      <div className="card flex flex-wrap items-center gap-3 px-4 py-3">
        {picker("left")}
        <button type="button" onClick={() => go(right.number, left.number)} className="btn px-2.5 py-1 text-sm" aria-label="Swap left and right">
          Swap
        </button>
        {picker("right")}
        <span className="ml-auto text-xs text-stone-500">
          {bothVideo
            ? "One set of controls plays both versions together."
            : bothStill
              ? "Scrolling one side scrolls the other."
              : "Different file types, so the two sides move on their own."}
        </span>
      </div>
      {bothVideo ? <CompareVideos left={left} right={right} /> : <CompareStills left={left} right={right} sync={bothStill} />}
    </div>
  );
}

function CompareStills({ left, right, sync }: { left: CompareSide; right: CompareSide; sync: boolean }) {
  const leftPane = useRef<HTMLDivElement>(null);
  const rightPane = useRef<HTMLDivElement>(null);
  const paneOf = (w: Which) => (w === "left" ? leftPane : rightPane);
  const [linked, setLinked] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    if (!sync || !linked) return;
    const a = leftPane.current?.querySelector<HTMLElement>("[data-proof-scroll]");
    const b = rightPane.current?.querySelector<HTMLElement>("[data-proof-scroll]");
    if (!a || !b) return;
    let leader: HTMLElement | null = null;
    let release = 0;
    const follow = (from: HTMLElement, to: HTMLElement) => () => {
      if (leader && leader !== from) return;
      leader = from;
      window.clearTimeout(release);
      release = window.setTimeout(() => (leader = null), 120);
      const y = from.scrollHeight - from.clientHeight;
      const x = from.scrollWidth - from.clientWidth;
      to.scrollTop = y > 0 ? (from.scrollTop / y) * (to.scrollHeight - to.clientHeight) : 0;
      to.scrollLeft = x > 0 ? (from.scrollLeft / x) * (to.scrollWidth - to.clientWidth) : 0;
    };
    const fa = follow(a, b);
    const fb = follow(b, a);
    a.addEventListener("scroll", fa, { passive: true });
    b.addEventListener("scroll", fb, { passive: true });
    return () => {
      a.removeEventListener("scroll", fa);
      b.removeEventListener("scroll", fb);
      window.clearTimeout(release);
    };
  }, [sync, linked]);

  const show = (which: Which, id: string) => {
    setSelected(id);
    paneOf(which).current?.querySelector(`[data-pin-id="${id}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  return (
    <>
      {sync && (
        <label className="flex items-center gap-2 text-xs text-stone-600">
          <input type="checkbox" checked={linked} onChange={(e) => setLinked(e.target.checked)} />
          Link scrolling
        </label>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        {(["left", "right"] as const).map((which) => {
          const s = which === "left" ? left : right;
          const pins = topLevel(s.comments);
          return (
            <section key={which} className="card min-w-0 overflow-hidden">
              <SideHeader side={s} />
              <div ref={paneOf(which)}>
                {s.url ? (
                  <ProofViewer
                    url={s.url}
                    fileKey={`${which}-${s.number}`}
                    mime={s.mime}
                    fileName={s.fileName}
                    overlay={(page) => <Pins pins={pins.filter((p) => p.page === page)} selected={selected} onPick={setSelected} />}
                  />
                ) : (
                  <p className="p-6 text-sm text-stone-500">This file couldn&apos;t be loaded. Refresh the page to try again.</p>
                )}
              </div>
              <CommentList comments={s.comments} selected={selected} onPick={(c) => show(which, c.id)} video={false} />
            </section>
          );
        })}
      </div>
    </>
  );
}

const SPEEDS = [0.5, 1, 1.5, 2];
const FRAME = 1 / 30;
const NEAR = 0.75;

function CompareVideos({ left, right }: { left: CompareSide; right: CompareSide }) {
  const leftVideo = useRef<HTMLVideoElement>(null);
  const rightVideo = useRef<HTMLVideoElement>(null);
  const [lengths, setLengths] = useState<{ left: number; right: number }>({ left: 0, right: 0 });
  const [aspects, setAspects] = useState<{ left: number; right: number }>({ left: 16 / 9, right: 16 / 9 });
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [sound, setSound] = useState<Which | "off">("right");
  const [selected, setSelected] = useState<string | null>(null);
  const [failed, setFailed] = useState<Which | null>(null);
  const duration = Math.max(lengths.left, lengths.right);
  const lead: Which = lengths.left > lengths.right ? "left" : "right";

  const both = useCallback((fn: (v: HTMLVideoElement, which: Which) => void) => {
    if (leftVideo.current) fn(leftVideo.current, "left");
    if (rightVideo.current) fn(rightVideo.current, "right");
  }, []);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const tick = () => {
      const master = (lead === "left" ? leftVideo : rightVideo).current;
      const follower = (lead === "left" ? rightVideo : leftVideo).current;
      if (master) {
        const t = master.currentTime;
        setTime(t);
        if (follower && t < (follower.duration || 0) && Math.abs(follower.currentTime - t) > 0.12) follower.currentTime = t;
        if (master.ended || master.paused) {
          setPlaying(false);
          return;
        }
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, lead]);

  useEffect(() => {
    both((v, w) => {
      v.playbackRate = speed;
      v.muted = sound !== w;
    });
  }, [speed, sound, both]);

  const seek = (t: number) => {
    const to = Math.max(0, Math.min(duration || 0, t));
    both((v) => {
      v.currentTime = Math.min(to, v.duration || to);
    });
    setTime(to);
  };
  const pause = () => {
    both((v) => v.pause());
    setPlaying(false);
  };
  const play = () => {
    if (time >= duration - 0.05) seek(0);
    both((v) => {
      if (v.currentTime < (v.duration || 0) - 0.05) void v.play().catch(() => undefined);
    });
    setPlaying(true);
  };
  const step = (delta: number) => {
    pause();
    seek(time + delta);
  };
  const pick = (c: ReviewComment) => {
    setSelected(c.id);
    if (c.at != null) {
      pause();
      seek(c.at);
    }
  };

  const differ = lengths.left > 0 && lengths.right > 0 && Math.abs(lengths.left - lengths.right) > 0.5;

  return (
    <>
      <div className="grid gap-4 lg:grid-cols-2">
        {(["left", "right"] as const).map((which) => {
          const s = which === "left" ? left : right;
          const pins = topLevel(s.comments).filter((p) => p.at != null && (p.id === selected || Math.abs(p.at - time) < NEAR));
          return (
            <section key={which} className="card min-w-0 overflow-hidden">
              <SideHeader side={s} />
              <div className="bg-stone-900 p-2">
                <div
                  className="relative mx-auto bg-black"
                  style={{ aspectRatio: aspects[which], width: `min(100%, calc((100vh - 24rem) * ${aspects[which]}))` }}
                  onClick={(e) => {
                    if ((e.target as HTMLElement).closest("[data-proof-pin]")) return;
                    if (playing) pause();
                    else play();
                  }}
                >
                  <video
                    ref={which === "left" ? leftVideo : rightVideo}
                    src={s.url ?? undefined}
                    preload="metadata"
                    playsInline
                    muted={sound !== which}
                    className="absolute inset-0 h-full w-full"
                    onLoadedMetadata={(e) => {
                      const v = e.currentTarget;
                      setLengths((l) => ({ ...l, [which]: v.duration || 0 }));
                      if (v.videoWidth && v.videoHeight) setAspects((a) => ({ ...a, [which]: v.videoWidth / v.videoHeight }));
                    }}
                    onError={() => setFailed(which)}
                  />
                  <Pins pins={pins} selected={selected} onPick={setSelected} />
                  {failed === which && (
                    <p className="absolute inset-0 grid place-items-center p-4 text-center text-sm text-white">This video couldn&apos;t be played. Refresh the page to try again.</p>
                  )}
                </div>
              </div>
              <CommentList comments={s.comments} selected={selected} onPick={pick} video />
            </section>
          );
        })}
      </div>
      <div className="card sticky bottom-2 z-20 space-y-2 px-4 py-3 shadow-lg">
        <div className="relative">
          <input
            type="range"
            min={0}
            max={duration || 0}
            step={0.01}
            value={Math.min(time, duration || 0)}
            onChange={(e) => {
              pause();
              seek(Number(e.target.value));
            }}
            aria-label="Timeline"
            className="w-full"
          />
          {duration > 0 &&
            (["left", "right"] as const).map((which, row) =>
              topLevel((which === "left" ? left : right).comments)
                .filter((c) => c.at != null)
                .map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => pick(c)}
                    title={`${which === "left" ? "Left" : "Right"} v${(which === "left" ? left : right).number}, comment ${c.pin} at ${timeLabel(c.at!)}`}
                    aria-label={`${which === "left" ? "Left" : "Right"} comment ${c.pin} at ${timeLabel(c.at!)}`}
                    className={`absolute h-2 w-2 -translate-x-1/2 rounded-full ${row === 0 ? "-top-2.5 bg-sky-600" : "-bottom-2.5 bg-violet-600"} ${c.resolved ? "opacity-40" : ""} ${selected === c.id ? "ring-2 ring-amber-400" : ""}`}
                    style={{ left: `${(c.at! / duration) * 100}%` }}
                  />
                )),
            )}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <button type="button" onClick={playing ? pause : play} className="btn-primary px-3 py-1.5">
            {playing ? "Pause" : "Play both"}
          </button>
          <button type="button" onClick={() => step(-FRAME)} className="btn px-2.5 py-1.5" aria-label="Back one frame">‹ Frame</button>
          <button type="button" onClick={() => step(FRAME)} className="btn px-2.5 py-1.5" aria-label="Forward one frame">Frame ›</button>
          <span className="tabular-nums text-stone-600">
            {timeLabel(time)} / {timeLabel(duration)}
          </span>
          <label className="ml-auto flex items-center gap-1.5 text-xs text-stone-600">
            Sound
            <select value={sound} onChange={(e) => setSound(e.target.value as Which | "off")} className="input py-1 text-xs">
              <option value="left">Left (v{left.number})</option>
              <option value="right">Right (v{right.number})</option>
              <option value="off">Off</option>
            </select>
          </label>
          <label className="flex items-center gap-1.5 text-xs text-stone-600">
            Speed
            <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="input py-1 text-xs">
              {SPEEDS.map((s) => (
                <option key={s} value={s}>{s}x</option>
              ))}
            </select>
          </label>
        </div>
        <p className="text-xs text-stone-500">
          <span className="mr-1 inline-block h-2 w-2 rounded-full bg-sky-600" />Left comments above the timeline,{" "}
          <span className="mx-1 inline-block h-2 w-2 rounded-full bg-violet-600" />right comments below.
          {differ && ` Lengths differ (v${left.number} ${timeLabel(lengths.left)}, v${right.number} ${timeLabel(lengths.right)}); the shorter one stops at its end.`}
        </p>
      </div>
    </>
  );
}

function topLevel(comments: ReviewComment[]) {
  return comments.filter((c) => !c.parent_id).sort((a, b) => (a.pin ?? 0) - (b.pin ?? 0));
}

function SideHeader({ side }: { side: CompareSide }) {
  const open = topLevel(side.comments).filter((c) => !c.resolved).length;
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 px-4 py-2 text-sm">
      <span className="rounded-md bg-stone-900 px-2 py-0.5 text-xs font-semibold text-white">v{side.number}</span>
      <span className="min-w-0 flex-1 truncate text-xs text-stone-500" title={side.fileName}>{side.label}</span>
      <span className="text-xs text-stone-500">{open} open</span>
    </div>
  );
}

function Pins({ pins, selected, onPick }: { pins: ReviewComment[]; selected: string | null; onPick: (id: string) => void }) {
  return (
    <>
      {pins.map((p) => (
        <div key={p.id} className="contents">
          {p.w != null && p.h != null && (
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute z-[5] ${
                p.style === "highlight"
                  ? `mix-blend-multiply ${p.resolved ? "bg-stone-300/40" : "bg-yellow-300/60"}`
                  : `border-2 ${p.resolved ? "border-stone-400 bg-stone-400/10" : "border-sky-600 bg-sky-400/15"}`
              }`}
              style={{ left: `${(p.x ?? 0) * 100}%`, top: `${(p.y ?? 0) * 100}%`, width: `${p.w * 100}%`, height: `${p.h * 100}%` }}
            />
          )}
          <button
            type="button"
            data-proof-pin
            data-pin-id={p.id}
            onClick={(e) => {
              e.stopPropagation();
              onPick(p.id);
            }}
            aria-label={`Comment ${p.pin}`}
            className={`absolute z-10 grid h-7 w-7 -translate-x-1/2 -translate-y-full place-items-center rounded-full rounded-bl-none border-2 border-white text-xs font-bold text-white shadow-md ${
              p.resolved ? "bg-stone-400" : "bg-sky-600"
            } ${selected === p.id ? "scale-110 ring-2 ring-amber-400" : ""}`}
            style={{ left: `${(p.x ?? 0) * 100}%`, top: `${(p.y ?? 0) * 100}%` }}
          >
            {p.pin}
          </button>
        </div>
      ))}
    </>
  );
}

function CommentList({
  comments,
  selected,
  onPick,
  video,
}: {
  comments: ReviewComment[];
  selected: string | null;
  onPick: (c: ReviewComment) => void;
  video: boolean;
}) {
  const [showResolved, setShowResolved] = useState(false);
  const all = topLevel(comments);
  const shown = all.filter((c) => showResolved || !c.resolved || c.id === selected);
  const resolved = all.filter((c) => c.resolved).length;
  return (
    <div className="border-t border-stone-200">
      <div className="flex items-center justify-between px-4 py-2 text-xs text-stone-500">
        <span className="font-semibold text-stone-800">Comments</span>
        {resolved > 0 && (
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={showResolved} onChange={(e) => setShowResolved(e.target.checked)} />
            Show resolved ({resolved})
          </label>
        )}
      </div>
      {shown.length === 0 ? (
        <p className="px-4 pb-4 text-sm text-stone-500">{all.length ? "All comments are resolved." : "No comments on this version."}</p>
      ) : (
        <ol className="max-h-72 overflow-y-auto">
          {shown.map((c) => {
            const replies = comments.filter((r) => r.parent_id === c.id).length;
            const cat = categoryInfo(c.category);
            return (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => onPick(c)}
                  className={`flex w-full items-start gap-2 border-t border-stone-100 px-4 py-2 text-left hover:bg-stone-50 ${selected === c.id ? "bg-amber-50" : ""} ${c.resolved ? "opacity-60" : ""}`}
                >
                  <span className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] font-bold text-white ${c.resolved ? "bg-stone-400" : "bg-sky-600"}`}>{c.pin}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs text-stone-500">
                      <span className="font-medium text-stone-800">{c.author}</span> · {video ? (c.at != null ? `at ${timeLabel(c.at)}` : "video") : `page ${c.page}`}
                      <span className={`ml-1.5 rounded px-1.5 py-0.5 text-[10px] font-semibold ${cat.tone}`}>{cat.label}</span>
                      {c.resolved && <span className="ml-1.5 text-[10px] font-semibold text-stone-500">Resolved</span>}
                    </span>
                    <span className="block whitespace-pre-wrap break-words text-sm text-stone-900">{c.body}</span>
                    {replies > 0 && <span className="text-xs text-stone-500">{replies} repl{replies === 1 ? "y" : "ies"}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
