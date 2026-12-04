"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireManager, requireProfile } from "@/lib/session";
import { createClient } from "@/lib/supabase/server";
import { PROOF_BUCKET, PROOF_MAX_BYTES, PROOF_TYPES, asCategory, mimeFromName, proofingOn } from "@/lib/proofing";
import { fileById, folderFromLink, listFiles, type DropboxFile } from "@/lib/dropbox";
import { GUEST_LINK_DAYS, guestLink, newGuestToken } from "@/lib/proof-guests";
import { createServiceClient } from "@/lib/supabase/service";

type Uploaded = { path: string; fileName: string; mimeType: string; size: number };
type Result = { error?: string; proofId?: string };

function checkFile(f: Uploaded, folder: string): string | null {
  if (!PROOF_TYPES[f.mimeType]) return "Proofs can be PDF, PNG, JPG, WebP or MP4 files.";
  if (!(f.size > 0 && f.size <= PROOF_MAX_BYTES)) return "Proof files can be up to 50 MB.";
  if (!f.path.startsWith(`${folder}/`) || f.path.includes("..")) return "That upload doesn't belong to this task.";
  if (!f.fileName.trim()) return "The file needs a name.";
  return null;
}

async function gate() {
  const me = await requireProfile();
  if (!proofingOn(me.role)) throw new Error("Proofing isn't turned on.");
  return me;
}

export async function createProof(taskId: string, title: string, file: Uploaded): Promise<Result> {
  await gate();
  const name = title.trim() || file.fileName.replace(/\.[^.]+$/, "");
  const bad = checkFile(file, taskId);
  if (bad) return { error: bad };
  const supabase = await createClient();
  const { data: proof, error } = await supabase.from("proofs").insert({ task_id: taskId, title: name }).select("id").single();
  if (error || !proof) {
    await supabase.storage.from(PROOF_BUCKET).remove([file.path]);
    return { error: error?.message ?? "Couldn't create the proof." };
  }
  const { error: vErr } = await supabase
    .from("proof_versions")
    .insert({ proof_id: proof.id, storage_path: file.path, file_name: file.fileName.trim(), mime_type: file.mimeType, size_bytes: file.size });
  if (vErr) return { error: vErr.message, proofId: proof.id };
  revalidatePath(`/tasks/${taskId}`);
  return { proofId: proof.id };
}

export async function addProofVersion(proofId: string, file: Uploaded): Promise<Result> {
  await gate();
  const supabase = await createClient();
  const { data: proof } = await supabase.from("proofs").select("task_id").eq("id", proofId).maybeSingle();
  if (!proof) return { error: "That proof no longer exists." };
  const bad = checkFile(file, proof.task_id);
  if (bad) return { error: bad };
  const { error } = await supabase
    .from("proof_versions")
    .insert({ proof_id: proofId, storage_path: file.path, file_name: file.fileName.trim(), mime_type: file.mimeType, size_bytes: file.size });
  if (error) {
    await supabase.storage.from(PROOF_BUCKET).remove([file.path]);
    return { error: error.message };
  }
  revalidatePath(`/proofs/${proofId}`);
  revalidatePath(`/tasks/${proof.task_id}`);
  return { proofId };
}

async function dropboxFolderFor(supabase: Awaited<ReturnType<typeof createClient>>, taskId: string) {
  const { data: allowed } = await supabase.rpc("can_upload_proof", { p_task: taskId });
  if (!allowed) return { error: "Only Admins, PMs and the task's people can add proofs." };
  const { data: task } = await supabase.from("tasks").select("project:projects(dropbox_url)").eq("id", taskId).maybeSingle();
  const link = (task?.project as unknown as { dropbox_url: string | null } | null)?.dropbox_url;
  if (!link) return { error: "This project doesn't have a Dropbox folder yet. An Admin can create one on the project page." };
  try {
    const folder = await folderFromLink(link);
    if (!folder) return { error: "Workhub can't reach this project's Dropbox folder. It may be outside the folders Workhub's Dropbox connection can open." };
    return { folder };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Couldn't reach Dropbox." };
  }
}

export async function listDropboxProofFiles(taskId: string): Promise<{ error?: string; files?: DropboxFile[]; folder?: string }> {
  await gate();
  const supabase = await createClient();
  const found = await dropboxFolderFor(supabase, taskId);
  if (!found.folder) return { error: found.error };
  try {
    const files = await listFiles(found.folder, (name) => !!mimeFromName(name));
    return { files, folder: found.folder.display };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Couldn't list the Dropbox folder." };
  }
}

export async function addDropboxProof(taskId: string, proofId: string | null, title: string, fileId: string): Promise<Result> {
  await gate();
  const supabase = await createClient();
  if (proofId) {
    const { data: proof } = await supabase.from("proofs").select("task_id").eq("id", proofId).maybeSingle();
    if (!proof) return { error: "That proof no longer exists." };
    if (proof.task_id !== taskId) return { error: "That proof belongs to another task." };
  }
  const found = await dropboxFolderFor(supabase, taskId);
  if (!found.folder) return { error: found.error };
  const file = await fileById(fileId).catch(() => null);
  if (!file) return { error: "That file isn't in Dropbox any more. Refresh the list and pick again." };
  if (!file.lower.startsWith(`${found.folder.lower}/`)) return { error: "Pick a file from this project's Dropbox folder." };
  const mime = mimeFromName(file.name);
  if (!mime) return { error: "Proofs can be PDF, PNG, JPG, WebP or MP4 files." };
  if (!(file.size > 0)) return { error: "That file is empty." };
  const version = { file_name: file.name, mime_type: mime, size_bytes: file.size, dropbox_id: file.id, dropbox_rev: file.rev, dropbox_path: file.path };

  let id = proofId;
  if (!id) {
    const name = title.trim() || file.name.replace(/\.[^.]+$/, "");
    const { data: proof, error } = await supabase.from("proofs").insert({ task_id: taskId, title: name }).select("id").single();
    if (error || !proof) return { error: error?.message ?? "Couldn't create the proof." };
    id = proof.id as string;
  }
  const { error: vErr } = await supabase.from("proof_versions").insert({ proof_id: id, ...version });
  if (vErr) return { error: vErr.message, proofId: proofId ? undefined : id };
  revalidatePath(`/proofs/${id}`);
  revalidatePath(`/tasks/${taskId}`);
  return { proofId: id };
}

export async function renameProof(fd: FormData) {
  await gate();
  const id = String(fd.get("id") ?? "");
  const title = String(fd.get("title") ?? "").trim();
  const back = `/proofs/${id}`;
  if (!title) redirect(`${back}?error=${encodeURIComponent("Give the proof a name.")}`);
  const supabase = await createClient();
  const { data, error } = await supabase.from("proofs").update({ title, updated_at: new Date().toISOString() }).eq("id", id).select("id");
  if (error) redirect(`${back}?error=${encodeURIComponent(error.message)}`);
  if (!data?.length) redirect(`${back}?error=${encodeURIComponent("Only Admins, PMs and the task's people can rename a proof.")}`);
  revalidatePath(back);
  redirect(`${back}?notice=${encodeURIComponent("Proof renamed.")}`);
}

export async function deleteProof(fd: FormData) {
  await requireManager();
  await gate();
  const id = String(fd.get("id") ?? "");
  const supabase = await createClient();
  const { data: proof } = await supabase.from("proofs").select("task_id, proof_versions(storage_path)").eq("id", id).maybeSingle();
  if (!proof) redirect("/");
  const paths = ((proof.proof_versions ?? []) as { storage_path: string | null }[]).flatMap((v) => (v.storage_path ? [v.storage_path] : []));
  const { error } = await supabase.from("proofs").delete().eq("id", id);
  if (error) redirect(`/proofs/${id}?error=${encodeURIComponent(error.message)}`);
  if (paths.length) await supabase.storage.from(PROOF_BUCKET).remove(paths);
  revalidatePath(`/tasks/${proof.task_id}`);
  redirect(`/tasks/${proof.task_id}?notice=${encodeURIComponent("Proof deleted, with all its versions and comments.")}`);
}

type Done = { error?: string };

async function proofPathFor(supabase: Awaited<ReturnType<typeof createClient>>, versionId: string) {
  const { data } = await supabase.from("proof_versions").select("proof_id").eq("id", versionId).maybeSingle();
  return data ? `/proofs/${data.proof_id}` : null;
}

export async function addProofComment(
  versionId: string,
  page: number,
  x: number,
  y: number,
  body: string,
  box?: { w: number; h: number; style?: "box" | "highlight" },
  mentions: string[] = [],
  internal = false,
  at?: number | null,
  category?: string,
): Promise<Done> {
  await gate();
  const text = body.trim();
  if (!text) return { error: "Write a comment first." };
  if (!(page >= 1 && x >= 0 && x <= 1 && y >= 0 && y <= 1)) return { error: "Place the pin on the proof." };
  const area = box && box.w > 0 && box.h > 0 ? { w: +Math.min(1 - x, box.w).toFixed(5), h: +Math.min(1 - y, box.h).toFixed(5) } : {};
  const supabase = await createClient();
  const me = await requireProfile();
  const { error } = await supabase
    .from("proof_comments")
    .insert({
      version_id: versionId,
      page,
      x: +x.toFixed(5),
      y: +y.toFixed(5),
      body: text,
      author_id: me.id,
      mentions: [...new Set(mentions)],
      internal,
      category: asCategory(category) ?? "general",
      ...(typeof at === "number" && Number.isFinite(at) && at >= 0 ? { at_seconds: +at.toFixed(3) } : {}),
      ...area,
      ...(box?.style === "highlight" && "w" in area ? { style: "highlight" } : {}),
    });
  if (error) {
    return { error: error.code === "42501" ? "Only people on this project can comment on its proofs." : error.message };
  }
  const path = await proofPathFor(supabase, versionId);
  if (path) revalidatePath(path);
  return {};
}

export async function replyProofComment(versionId: string, parentId: string, body: string, mentions: string[] = []): Promise<Done> {
  await gate();
  const text = body.trim();
  if (!text) return { error: "Write a reply first." };
  const supabase = await createClient();
  const me = await requireProfile();
  const { error } = await supabase.from("proof_comments").insert({ version_id: versionId, parent_id: parentId, body: text, author_id: me.id, mentions: [...new Set(mentions)] });
  if (error) return { error: error.message };
  const path = await proofPathFor(supabase, versionId);
  if (path) revalidatePath(path);
  return {};
}

export async function resolveProofComment(commentId: string, resolved: boolean): Promise<Done> {
  await gate();
  const supabase = await createClient();
  const { error } = await supabase.rpc("resolve_proof_comment", { p_comment: commentId, p_resolved: resolved });
  return error ? { error: error.message } : {};
}

export async function setProofCommentCategory(commentId: string, category: string): Promise<Done> {
  await gate();
  const cat = asCategory(category);
  if (!cat) return { error: "Pick a category." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_proof_comment_category", { p_comment: commentId, p_category: cat });
  return error ? { error: error.message } : {};
}

export async function setProofReviewerFocus(proofId: string, reviewerId: string, focus: string): Promise<Done> {
  await gate();
  const value = focus ? asCategory(focus) : null;
  if (focus && (!value || value === "general")) return { error: "Pick a focus." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("proof_reviewers").update({ focus: value }).eq("id", reviewerId).select("id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "Only Admins, PMs, the project owner and the task's people can change reviewers." };
  revalidatePath(`/proofs/${proofId}`);
  return {};
}

export async function deleteProofComment(commentId: string): Promise<Done> {
  await gate();
  const supabase = await createClient();
  const { data, error } = await supabase.from("proof_comments").delete().eq("id", commentId).select("id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "You can only delete your own comments." };
  return {};
}

export async function decideProof(proofId: string, status: "in_review" | "changes_requested" | "approved"): Promise<Done> {
  await gate();
  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_proof", { p_proof: proofId, p_status: status });
  if (error) return { error: error.message };
  revalidatePath(`/proofs/${proofId}`);
  return {};
}

export async function addProofReviewer(proofId: string, profileId: string, approver: boolean): Promise<Done> {
  await gate();
  if (!profileId) return { error: "Pick someone." };
  const supabase = await createClient();
  const { error } = await supabase.from("proof_reviewers").insert({ proof_id: proofId, profile_id: profileId, approver });
  if (error) return { error: error.code === "23505" ? "They're already on this proof." : error.code === "42501" ? "Only Admins, PMs, the project owner and the task's people can add reviewers." : error.message };
  revalidatePath(`/proofs/${proofId}`);
  return {};
}

export async function setProofReviewerRole(proofId: string, reviewerId: string, approver: boolean): Promise<Done> {
  await gate();
  const supabase = await createClient();
  const { data, error } = await supabase.from("proof_reviewers").update({ approver }).eq("id", reviewerId).select("id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "Only Admins, PMs, the project owner and the task's people can change reviewers." };
  revalidatePath(`/proofs/${proofId}`);
  return {};
}

export async function removeProofReviewer(proofId: string, reviewerId: string): Promise<Done> {
  await gate();
  const supabase = await createClient();
  const { data, error } = await supabase.from("proof_reviewers").delete().eq("id", reviewerId).select("id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "Only Admins, PMs, the project owner and the task's people can remove reviewers." };
  revalidatePath(`/proofs/${proofId}`);
  return {};
}

export async function setProofDecisionRule(proofId: string, rule: "all" | "any"): Promise<Done> {
  await gate();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("proofs")
    .update({ decision_rule: rule === "any" ? "any" : "all", updated_at: new Date().toISOString() })
    .eq("id", proofId)
    .select("id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "Only Admins, PMs and the task's people can change this." };
  revalidatePath(`/proofs/${proofId}`);
  return {};
}

export async function setProofSignoff(proofId: string, needed: boolean): Promise<Done> {
  await gate();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("proofs")
    .update({ needs_signoff: needed, updated_at: new Date().toISOString() })
    .eq("id", proofId)
    .select("id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "Only Admins, PMs and the task's people can change this." };
  revalidatePath(`/proofs/${proofId}`);
  return {};
}

async function logGuest(guestId: string, proofId: string, action: "invited" | "new_link" | "revoked") {
  await createServiceClient()?.from("proof_guest_log").insert({ guest_id: guestId, proof_id: proofId, action });
}

export async function inviteProofGuest(
  proofId: string,
  input: { name: string; email: string; company: string; approver: boolean },
): Promise<Done & { link?: string }> {
  const me = await gate();
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  if (!name) return { error: "Add the guest's name." };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: "Add a valid email address." };
  if (email.endsWith("@augustineagency.com")) return { error: "Augustine staff should be added as reviewers, not guests." };
  const { token, hash } = newGuestToken();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("proof_guests")
    .insert({
      proof_id: proofId,
      name,
      email,
      company: input.company.trim() || null,
      approver: input.approver,
      token_hash: hash,
      expires_at: new Date(Date.now() + GUEST_LINK_DAYS * 86400000).toISOString(),
      invited_by: me.id,
    })
    .select("id")
    .single();
  if (error || !data) {
    return { error: error?.code === "23505" ? "That email is already a guest on this proof. Use New link instead." : error?.code === "42501" ? "Only Admins, PMs and the project owner can invite guests." : (error?.message ?? "Couldn't add the guest.") };
  }
  await logGuest(data.id, proofId, "invited");
  revalidatePath(`/proofs/${proofId}`);
  return { link: guestLink(token) };
}

export async function newProofGuestLink(proofId: string, guestId: string): Promise<Done & { link?: string }> {
  await gate();
  const { token, hash } = newGuestToken();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("proof_guests")
    .update({ token_hash: hash, revoked_at: null, expires_at: new Date(Date.now() + GUEST_LINK_DAYS * 86400000).toISOString() })
    .eq("id", guestId)
    .select("id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "Only Admins, PMs and the project owner can manage guests." };
  await logGuest(guestId, proofId, "new_link");
  revalidatePath(`/proofs/${proofId}`);
  return { link: guestLink(token) };
}

export async function revokeProofGuest(proofId: string, guestId: string): Promise<Done> {
  await gate();
  const supabase = await createClient();
  const { data, error } = await supabase.from("proof_guests").update({ revoked_at: new Date().toISOString() }).eq("id", guestId).select("id");
  if (error) return { error: error.message };
  if (!data?.length) return { error: "Only Admins, PMs and the project owner can manage guests." };
  await logGuest(guestId, proofId, "revoked");
  revalidatePath(`/proofs/${proofId}`);
  return {};
}
