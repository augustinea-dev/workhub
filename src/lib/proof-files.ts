import type { SupabaseClient } from "@supabase/supabase-js";
import { revisionLink } from "@/lib/dropbox";
import { PROOF_BUCKET } from "@/lib/proofing";

type Source = { storage_path: string | null; dropbox_rev: string | null };

export async function proofFileUrl(db: SupabaseClient, v: Source): Promise<string | null> {
  if (v.dropbox_rev) {
    try {
      return await revisionLink(v.dropbox_rev);
    } catch {
      return null;
    }
  }
  if (!v.storage_path) return null;
  const { data } = await db.storage.from(PROOF_BUCKET).createSignedUrl(v.storage_path, 60 * 60);
  return data?.signedUrl ?? null;
}
