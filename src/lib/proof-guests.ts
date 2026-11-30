import { createHash, randomBytes } from "node:crypto";
import { createServiceClient } from "@/lib/supabase/service";

export const GUEST_LINK_DAYS = 30;

export function newGuestToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashGuestToken(token) };
}

export function hashGuestToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export type GuestAccess = {
  guest: { id: string; name: string; company: string | null; approver: boolean; proof_id: string; last_seen_at: string | null };
  proofId: string;
  closed: boolean;
};

export async function guestFromToken(token: string): Promise<GuestAccess | null> {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token) || !process.env.PROOFING) return null;
  const db = createServiceClient();
  if (!db) return null;
  const { data } = await db
    .from("proof_guests")
    .select("id, name, company, approver, proof_id, last_seen_at, expires_at, revoked_at, proof:proofs!proof_guests_proof_id_fkey(task:tasks(project:projects(status)))")
    .eq("token_hash", hashGuestToken(token))
    .maybeSingle();
  if (!data || data.revoked_at || new Date(data.expires_at) < new Date()) return null;
  const status = (data.proof as unknown as { task: { project: { status: string } } } | null)?.task.project.status;
  return {
    guest: { id: data.id, name: data.name, company: data.company, approver: data.approver, proof_id: data.proof_id, last_seen_at: data.last_seen_at },
    proofId: data.proof_id,
    closed: status === "complete" || status === "cancelled",
  };
}

export function guestLink(token: string): string {
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000");
  return `${base}/review/${token}`;
}
