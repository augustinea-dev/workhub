import type { UserRole } from "@/lib/types";

export const PROOF_BUCKET = "proofs";
export const PROOF_MAX_BYTES = 50 * 1024 * 1024;
export const PROOF_TYPES: Record<string, string> = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "video/mp4": "mp4",
};

export const isVideo = (mime: string) => mime.startsWith("video/");

const MIME_BY_EXT: Record<string, string> = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", mp4: "video/mp4" };

export function mimeFromName(name: string): string | null {
  return MIME_BY_EXT[name.split(".").pop()?.toLowerCase() ?? ""] ?? null;
}

export function timeLabel(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export type CommentCategory = "general" | "visual" | "audio" | "copy" | "technical" | "brand";

export const COMMENT_CATEGORIES: { value: CommentCategory; label: string; tone: string; dot: string }[] = [
  { value: "general", label: "General", tone: "bg-stone-100 text-stone-700", dot: "bg-stone-400" },
  { value: "visual", label: "Visual", tone: "bg-violet-100 text-violet-900", dot: "bg-violet-500" },
  { value: "audio", label: "Audio", tone: "bg-teal-100 text-teal-900", dot: "bg-teal-500" },
  { value: "copy", label: "Copy/Text", tone: "bg-amber-100 text-amber-900", dot: "bg-amber-500" },
  { value: "technical", label: "Technical", tone: "bg-sky-100 text-sky-900", dot: "bg-sky-500" },
  { value: "brand", label: "Brand/Legal", tone: "bg-rose-100 text-rose-900", dot: "bg-rose-500" },
];

export const FOCUS_CATEGORIES = COMMENT_CATEGORIES.filter((c) => c.value !== "general");

export function asCategory(v: unknown): CommentCategory | null {
  return COMMENT_CATEGORIES.some((c) => c.value === v) ? (v as CommentCategory) : null;
}

export const categoryInfo = (v: string) => COMMENT_CATEGORIES.find((c) => c.value === v) ?? COMMENT_CATEGORIES[0];

export type ProofStatus = "in_review" | "changes_requested" | "ready_for_signoff" | "approved";

export const PROOF_STATUSES: { value: ProofStatus; label: string; tone: string }[] = [
  { value: "in_review", label: "In review", tone: "bg-sky-100 text-sky-900" },
  { value: "changes_requested", label: "Changes requested", tone: "bg-amber-100 text-amber-900" },
  { value: "ready_for_signoff", label: "Ready for sign-off", tone: "bg-violet-100 text-violet-900" },
  { value: "approved", label: "Approved", tone: "bg-emerald-100 text-emerald-900" },
];

export const proofStatus = (s: ProofStatus) => PROOF_STATUSES.find((x) => x.value === s) ?? PROOF_STATUSES[0];

export function proofingOn(role: UserRole): boolean {
  const mode = process.env.PROOFING;
  return mode === "all" || (mode === "admins" && role === "admin");
}

export type ProofVersion = {
  id: string;
  proof_id: string;
  number: number;
  storage_path: string | null;
  dropbox_id: string | null;
  dropbox_rev: string | null;
  dropbox_path: string | null;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  created_by: string | null;
  created_at: string;
};

export type Proof = {
  id: string;
  task_id: string;
  title: string;
  status: ProofStatus;
  decided_by: string | null;
  decided_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export function sizeLabel(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
