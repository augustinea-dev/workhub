"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { isVideo, timeLabel } from "@/lib/proofing";

const ZOOMS = [1, 1.25, 1.5, 2];
const PDFJS_URL = "/pdfjs/pdf.min.mjs";

type PageSize = { width: number; height: number };

export type VideoMarker = { id: string; t: number; pin: number | null; resolved: boolean };

export function ProofViewer({
  url,
  fileKey,
  mime,
  fileName,
  overlay,
  onPageClick,
  onTime,
  seek,
  markers = [],
  onMarker,
}: {
  url: string;
  fileKey?: string;
  mime: string;
  fileName: string;
  overlay?: (page: number) => ReactNode;
  onPageClick?: (page: number, x: number, y: number, w?: number, h?: number) => void;
  onTime?: (seconds: number) => void;
  seek?: { t: number; key: number } | null;
  markers?: VideoMarker[];
  onMarker?: (id: string) => void;
}) {
  const sourceKey = fileKey ?? url.split("?")[0];
  const [source, setSource] = useState({ key: sourceKey, url });
  if (source.key !== sourceKey) setSource({ key: sourceKey, url });
  const fileUrl = source.url;
  const [drag, setDrag] = useState<{ page: number; x0: number; y0: number; x1: number; y1: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [boxWidth, setBoxWidth] = useState(0);
  const [zoom, setZoom] = useState(0);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [sizes, setSizes] = useState<PageSize[]>([]);
  const [error, setError] = useState<string | null>(null);
  const isPdf = mime === "application/pdf";
  const video = isVideo(mime);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBoxWidth(el.clientWidth));
    ro.observe(el);
    setBoxWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!isPdf) return;
    let cancelled = false;
    let loaded: PDFDocumentProxy | null = null;
    setDoc(null);
    setSizes([]);
    setError(null);
    (async () => {
      const pdfjs = (await import(/* webpackIgnore: true */ PDFJS_URL)) as typeof import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
      loaded = await pdfjs.getDocument({ url: fileUrl }).promise;
      const out: PageSize[] = [];
      for (let i = 1; i <= loaded.numPages; i++) {
        const v = (await loaded.getPage(i)).getViewport({ scale: 1 });
        out.push({ width: v.width, height: v.height });
      }
      if (cancelled) return;
      setSizes(out);
      setDoc(loaded);
    })().catch(() => {
      if (!cancelled) setError("This PDF couldn't be opened. Try downloading it instead.");
    });
    return () => {
      cancelled = true;
      loaded?.destroy();
    };
  }, [fileUrl, isPdf]);

  const width = Math.max(200, Math.floor((boxWidth - 32) * ZOOMS[zoom]));

  const at = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)), r };
  };
  const pointer = (page: number) =>
    onPageClick
      ? {
          onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
            if (e.button !== 0 || (e.target as HTMLElement).closest("[data-proof-pin]")) return;
            const p = at(e);
            e.currentTarget.setPointerCapture(e.pointerId);
            setDrag({ page, x0: p.x, y0: p.y, x1: p.x, y1: p.y });
          },
          onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
            if (!drag || drag.page !== page) return;
            const p = at(e);
            setDrag({ ...drag, x1: p.x, y1: p.y });
          },
          onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
            if (!drag || drag.page !== page) return;
            const p = at(e);
            setDrag(null);
            const w = Math.abs(p.x - drag.x0);
            const h = Math.abs(p.y - drag.y0);
            if (w * p.r.width < 8 && h * p.r.height < 8) onPageClick(page, drag.x0, drag.y0);
            else onPageClick(page, Math.min(drag.x0, p.x), Math.min(drag.y0, p.y), w, h);
          },
        }
      : {};
  const liveBox = (page: number) =>
    drag && drag.page === page ? (
      <div
        className="pointer-events-none absolute z-20 border-2 border-dashed border-sky-600 bg-sky-400/15"
        style={{
          left: `${Math.min(drag.x0, drag.x1) * 100}%`,
          top: `${Math.min(drag.y0, drag.y1) * 100}%`,
          width: `${Math.abs(drag.x1 - drag.x0) * 100}%`,
          height: `${Math.abs(drag.y1 - drag.y0) * 100}%`,
        }}
      />
    ) : null;

  return (
    <div className="flex min-w-0 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 bg-white px-4 py-2 text-xs text-stone-600">
        <span>{isPdf ? (sizes.length ? `${sizes.length} page${sizes.length === 1 ? "" : "s"}` : "Loading…") : video ? "Video" : "Image"}</span>
        <div className="flex items-center gap-1" role="group" aria-label="Zoom">
          {ZOOMS.map((z, i) => (
            <button
              key={z}
              type="button"
              onClick={() => setZoom(i)}
              aria-pressed={zoom === i}
              className={`rounded px-2 py-1 font-medium tabular-nums ${zoom === i ? "bg-stone-900 text-white" : "hover:bg-stone-100"}`}
            >
              {i === 0 ? "Fit" : `${Math.round(z * 100)}%`}
            </button>
          ))}
          <a href={fileUrl} download={fileName} className="ml-2 rounded px-2 py-1 font-medium text-blue-700 hover:bg-stone-100">Download</a>
        </div>
      </div>
      <div ref={box} data-proof-scroll className="max-h-[calc(100vh-14rem)] overflow-auto bg-stone-200/70 p-4">
        {error ? (
          <p className="rounded-md bg-white p-6 text-center text-sm text-stone-600">{error}</p>
        ) : isPdf ? (
          <div className="flex flex-col items-center gap-4">
            {sizes.map((s, i) => (
              <div
                key={i}
                data-page={i + 1}
                {...pointer(i + 1)}
                className={`relative shrink-0 select-none bg-white shadow ${onPageClick ? "cursor-crosshair" : ""}`}
                style={{ width, height: Math.round((width * s.height) / s.width) }}
              >
                {doc && <PdfPage doc={doc} page={i + 1} width={width} />}
                {overlay?.(i + 1)}
                {liveBox(i + 1)}
              </div>
            ))}
          </div>
        ) : video ? (
          <VideoStage
            url={fileUrl}
            width={width}
            fit={zoom === 0}
            handlers={pointer(1)}
            commenting={!!onPageClick}
            overlay={overlay?.(1)}
            live={liveBox(1)}
            onTime={onTime}
            seek={seek}
            markers={markers}
            onMarker={onMarker}
          />
        ) : (
          <div className="flex justify-center">
            <div data-page={1} {...pointer(1)} className={`relative shrink-0 select-none shadow ${onPageClick ? "cursor-crosshair" : ""}`} style={{ width }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={fileUrl} alt={fileName} className="block h-auto w-full select-none" draggable={false} />
              {overlay?.(1)}
              {liveBox(1)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function PdfPage({ doc, page, width }: { doc: PDFDocumentProxy; page: number; width: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let cancelled = false;
    let task: { cancel: () => void; promise: Promise<void> } | null = null;
    (async () => {
      const p = await doc.getPage(page);
      if (cancelled || !canvas.current) return;
      const base = p.getViewport({ scale: 1 });
      const ratio = window.devicePixelRatio || 1;
      const viewport = p.getViewport({ scale: (width / base.width) * ratio });
      const c = canvas.current;
      c.width = Math.floor(viewport.width);
      c.height = Math.floor(viewport.height);
      task = p.render({ canvas: c, viewport });
      await task.promise.catch(() => undefined);
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, page, width]);
  return <canvas ref={canvas} className="absolute inset-0 h-full w-full" aria-label={`Page ${page}`} />;
}

const SPEEDS = [0.5, 1, 1.5, 2];
const FRAME = 1 / 30;

type Handlers = {
  onPointerDown?: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerMove?: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerUp?: (e: React.PointerEvent<HTMLDivElement>) => void;
};

function VideoStage({
  url,
  width,
  fit,
  handlers,
  commenting,
  overlay,
  live,
  onTime,
  seek,
  markers,
  onMarker,
}: {
  url: string;
  width: number;
  fit: boolean;
  handlers: Handlers;
  commenting: boolean;
  overlay: ReactNode;
  live: ReactNode;
  onTime?: (seconds: number) => void;
  seek?: { t: number; key: number } | null;
  markers: VideoMarker[];
  onMarker?: (id: string) => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [failed, setFailed] = useState(false);
  const [started, setStarted] = useState(false);
  const [aspect, setAspect] = useState(16 / 9);
  const [viewH, setViewH] = useState(800);

  useEffect(() => {
    const onResize = () => setViewH(window.innerHeight);
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const stageWidth = fit ? Math.max(240, Math.min(width, Math.floor((viewH - 340) * aspect))) : width;

  useEffect(() => {
    const v = ref.current;
    if (!v || !seek) return;
    setStarted(true);
    v.pause();
    v.currentTime = Math.min(seek.t, v.duration || seek.t);
  }, [seek]);

  const report = () => {
    const v = ref.current;
    if (!v) return;
    setTime(v.currentTime);
    onTime?.(v.currentTime);
  };
  const toggle = () => {
    const v = ref.current;
    if (!v) return;
    if (v.paused) void v.play();
    else v.pause();
  };
  const jump = (delta: number) => {
    const v = ref.current;
    if (!v) return;
    v.pause();
    v.currentTime = Math.max(0, Math.min(v.duration || 0, v.currentTime + delta));
  };

  if (failed) {
    return <p className="rounded-md bg-white p-6 text-center text-sm text-stone-600">This video couldn&apos;t be played here. Use Download to watch it.</p>;
  }

  return (
    <div className="mx-auto flex flex-col gap-2" style={{ width: stageWidth }}>
      <div
        data-page={1}
        tabIndex={0}
        aria-label={playing ? "Video playing. Press Space to pause." : commenting ? "Video paused. Click to pin a comment, or press Space to play." : "Video. Press Space to play."}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === " " || e.key === "k") {
            e.preventDefault();
            toggle();
          } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();
            jump((e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? FRAME : 5));
          }
        }}
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest("[data-proof-pin]")) return;
          if (playing || !commenting || !started) {
            e.preventDefault();
            toggle();
            return;
          }
          handlers.onPointerDown?.(e);
        }}
        onPointerMove={handlers.onPointerMove}
        onPointerUp={handlers.onPointerUp}
        className={`relative shrink-0 select-none bg-black shadow outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${!playing && commenting ? "cursor-crosshair" : "cursor-pointer"}`}
      >
        <video
          ref={ref}
          src={url}
          preload="metadata"
          playsInline
          className="block h-auto w-full"
          onLoadedMetadata={(e) => {
            setDuration(e.currentTarget.duration);
            if (e.currentTarget.videoWidth && e.currentTarget.videoHeight) setAspect(e.currentTarget.videoWidth / e.currentTarget.videoHeight);
          }}
          onTimeUpdate={report}
          onSeeked={report}
          onPlay={() => {
            setPlaying(true);
            setStarted(true);
          }}
          onPause={() => {
            setPlaying(false);
            report();
          }}
          onError={() => setFailed(true)}
        />
        {!playing && overlay}
        {live}
        {!playing && !started && (
          <span aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 grid h-14 w-14 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-black/60 text-2xl text-white">
            ▶
          </span>
        )}
      </div>

      <div className="rounded-md bg-white px-3 py-2 shadow-sm">
        <div className="relative h-4">
          {duration > 0 &&
            markers.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onMarker?.(m.id)}
                title={`Comment ${m.pin ?? ""} at ${timeLabel(m.t)}`}
                aria-label={`Comment ${m.pin ?? ""} at ${timeLabel(m.t)}`}
                className={`absolute top-0 grid h-4 min-w-4 -translate-x-1/2 place-items-center rounded-full px-1 text-[9px] font-bold text-white ${m.resolved ? "bg-stone-400" : "bg-sky-600"}`}
                style={{ left: `${Math.min(100, (m.t / duration) * 100)}%` }}
              >
                {m.pin}
              </button>
            ))}
        </div>
        <input
          type="range"
          min={0}
          max={duration || 0}
          step={0.01}
          value={Math.min(time, duration || 0)}
          onChange={(e) => {
            const v = ref.current;
            if (v) v.currentTime = Number(e.target.value);
          }}
          aria-label="Position in the video"
          className="w-full accent-sky-600"
        />
        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-stone-600">
          <button type="button" onClick={toggle} className="btn px-2.5 py-1 text-xs" aria-label={playing ? "Pause" : "Play"}>
            {playing ? "Pause" : "Play"}
          </button>
          <button type="button" onClick={() => jump(-FRAME)} className="rounded px-1.5 py-1 hover:bg-stone-100" aria-label="Back one frame">‹ Frame</button>
          <button type="button" onClick={() => jump(FRAME)} className="rounded px-1.5 py-1 hover:bg-stone-100" aria-label="Forward one frame">Frame ›</button>
          <span className="tabular-nums">
            {timeLabel(time)} / {timeLabel(duration)}
          </span>
          <label className="ml-auto flex items-center gap-1">
            Speed
            <select
              value={speed}
              onChange={(e) => {
                const n = Number(e.target.value);
                setSpeed(n);
                if (ref.current) ref.current.playbackRate = n;
              }}
              className="rounded border border-stone-300 px-1 py-0.5"
            >
              {SPEEDS.map((n) => (
                <option key={n} value={n}>{n}x</option>
              ))}
            </select>
          </label>
        </div>
        {commenting && <p className="mt-1 text-xs text-stone-500">Pause on a frame, then click it to pin a comment or drag to mark an area.</p>}
      </div>
    </div>
  );
}
