"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { addDropboxProof, addProofVersion, createProof, listDropboxProofFiles } from "@/app/(app)/proofs/actions";
import type { DropboxFile } from "@/lib/dropbox";
import { createClient } from "@/lib/supabase/client";
import { PROOF_BUCKET, PROOF_MAX_BYTES, PROOF_TYPES, sizeLabel } from "@/lib/proofing";

type Source = "dropbox" | "upload";

export function ProofUpload({ taskId, proofId }: { taskId: string; proofId?: string }) {
  const router = useRouter();
  const [source, setSource] = useState<Source>("dropbox");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const uid = proofId ?? taskId;

  function done(res: { error?: string; proofId?: string }) {
    setBusy(false);
    if (res.error) {
      setError(res.error);
      return false;
    }
    setTitle("");
    if (proofId) router.refresh();
    else router.push(`/proofs/${res.proofId}`);
    return true;
  }

  return (
    <div className="space-y-3">
      <div role="tablist" aria-label="Where the file comes from" className="inline-flex rounded-md border border-stone-300 p-0.5 text-sm">
        {(["dropbox", "upload"] as const).map((s) => (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={source === s}
            onClick={() => {
              setSource(s);
              setError(null);
            }}
            className={`rounded px-3 py-1 font-medium ${source === s ? "bg-stone-800 text-white" : "text-stone-600 hover:bg-stone-100"}`}
          >
            {s === "dropbox" ? "From Dropbox" : "Upload a file"}
          </button>
        ))}
      </div>
      {!proofId && (
        <div className="max-w-md">
          <label className="label" htmlFor={`proof-title-${uid}`}>Proof name</label>
          <input
            id={`proof-title-${uid}`}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Defaults to the file name"
            className="input w-full"
          />
        </div>
      )}
      {source === "dropbox" ? (
        <DropboxPicker
          taskId={taskId}
          proofId={proofId}
          busy={busy}
          onAdd={async (fileId) => {
            setError(null);
            setBusy(true);
            done(await addDropboxProof(taskId, proofId ?? null, title, fileId));
          }}
        />
      ) : (
        <UploadForm
          uid={uid}
          proofId={proofId}
          busy={busy}
          onUpload={async (file) => {
            setError(null);
            const ext = PROOF_TYPES[file.type];
            const bad = !ext ? "Proofs can be PDF, PNG, JPG, WebP or MP4 files." : file.size > PROOF_MAX_BYTES ? "Uploads can be up to 50 MB. Use From Dropbox for bigger files." : null;
            if (bad) {
              setError(bad);
              return false;
            }
            setBusy(true);
            const path = `${taskId}/${crypto.randomUUID()}.${ext}`;
            const { error: upErr } = await createClient().storage.from(PROOF_BUCKET).upload(path, file, { contentType: file.type });
            if (upErr) {
              setBusy(false);
              setError(upErr.message);
              return false;
            }
            const uploaded = { path, fileName: file.name, mimeType: file.type, size: file.size };
            return done(proofId ? await addProofVersion(proofId, uploaded) : await createProof(taskId, title, uploaded));
          }}
        />
      )}
      {error && (
        <p role="alert" className="text-sm text-red-700">{error}</p>
      )}
    </div>
  );
}

function DropboxPicker({
  taskId,
  proofId,
  busy,
  onAdd,
}: {
  taskId: string;
  proofId?: string;
  busy: boolean;
  onAdd: (fileId: string) => void;
}) {
  const [files, setFiles] = useState<DropboxFile[] | null>(null);
  const [folder, setFolder] = useState("");
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [picked, setPicked] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setListError(null);
    const res = await listDropboxProofFiles(taskId);
    setLoading(false);
    if (res.error) return setListError(res.error);
    setFiles(res.files ?? []);
    setFolder(res.folder ?? "");
    if (picked && !res.files?.some((f) => f.id === picked)) setPicked(null);
  }

  const q = filter.trim().toLowerCase();
  const shown = (files ?? []).filter((f) => !q || `${f.folder}/${f.name}`.toLowerCase().includes(q));

  if (!files) {
    return (
      <div className="space-y-2">
        <button type="button" onClick={load} disabled={loading} className="btn disabled:opacity-50">
          {loading ? "Opening the project folder…" : "Browse the project's Dropbox folder"}
        </button>
        {listError && <p role="alert" className="text-sm text-red-700">{listError}</p>}
        <p className="text-xs text-stone-500">PDF, PNG, JPG, WebP or MP4 files saved in this project&apos;s Dropbox folder. No size limit; nothing is copied.</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter by name or folder"
          aria-label="Filter files"
          className="input min-w-48 flex-1"
        />
        <button type="button" onClick={load} disabled={loading} className="btn disabled:opacity-50">
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>
      <p className="truncate text-xs text-stone-500" title={folder}>Dropbox: {folder}</p>
      {listError && <p role="alert" className="text-sm text-red-700">{listError}</p>}
      {shown.length === 0 ? (
        <p className="rounded-md border border-dashed border-stone-300 p-4 text-sm text-stone-500">
          {files.length === 0 ? "No PDF, image or MP4 files in this folder yet. Save the file to the project's Dropbox folder, then Refresh." : "No files match the filter."}
        </p>
      ) : (
        <ul role="radiogroup" aria-label="Dropbox files" className="max-h-72 divide-y divide-stone-100 overflow-y-auto rounded-md border border-stone-200 bg-white">
          {shown.map((f) => (
            <li key={f.id}>
              <label className={`flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-stone-50 ${picked === f.id ? "bg-blue-50" : ""}`}>
                <input type="radio" aria-label={f.name} name={`dropbox-file-${proofId ?? taskId}`} checked={picked === f.id} onChange={() => setPicked(f.id)} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{f.name}</span>
                  <span className="block truncate text-xs text-stone-500">
                    {f.folder ? `${f.folder} · ` : ""}
                    {sizeLabel(f.size)} · {new Date(f.modified).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      <button type="button" disabled={busy || !picked} onClick={() => picked && onAdd(picked)} className="btn-primary disabled:opacity-50">
        {busy ? "Adding…" : proofId ? "Add as new version" : "Add proof"}
      </button>
    </div>
  );
}

function UploadForm({
  uid,
  proofId,
  busy,
  onUpload,
}: {
  uid: string;
  proofId?: string;
  busy: boolean;
  onUpload: (file: File) => Promise<boolean>;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    if (await onUpload(file)) {
      setFile(null);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
      <div className="min-w-48 flex-1">
        <label className="label" htmlFor={`proof-file-${uid}`}>{proofId ? "New version" : "File"}</label>
        <input
          ref={input}
          id={`proof-file-${uid}`}
          type="file"
          accept="application/pdf,image/png,image/jpeg,image/webp,video/mp4"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="block w-full text-sm text-stone-700 file:mr-3 file:rounded-md file:border file:border-stone-300 file:bg-white file:px-3 file:py-1.5 file:text-sm file:font-medium hover:file:bg-stone-50"
        />
      </div>
      <button type="submit" disabled={busy || !file} className="btn-primary disabled:opacity-50">
        {busy ? "Uploading…" : proofId ? "Upload version" : "Add proof"}
      </button>
      <p className="w-full text-xs text-stone-500">PDF, PNG, JPG, WebP or MP4 video, up to 50 MB.</p>
    </form>
  );
}
