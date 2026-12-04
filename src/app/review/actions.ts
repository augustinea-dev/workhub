"use server";

import { revalidatePath } from "next/cache";
import { guestFromToken, guestMentionPeople } from "@/lib/proof-guests";
import { asCategory } from "@/lib/proofing";
import { createServiceClient } from "@/lib/supabase/service";

type Done = { error?: string };
const GONE = "This review link has expired or was turned off. Ask your Augustine contact for a new one.";

async function access(token: string) {
  const a = await guestFromToken(token);
  const db = createServiceClient();
  if (!a || !db) return null;
  const { data: latest } = await db
    .from("proof_versions")
    .select("id")
    .eq("proof_id", a.proofId)
    .order("number", { ascending: false })
    .limit(1)
    .maybeSingle();
  return latest ? { ...a, db, latestId: latest.id as string } : null;
}

async function allowedMentions(proofId: string, mentions: string[]): Promise<string[]> {
  if (!Array.isArray(mentions) || !mentions.length) return [];
  const ok = new Set((await guestMentionPeople(proofId)).map((p) => p.id));
  return [...new Set(mentions.filter((m) => typeof m === "string" && ok.has(m)))];
}

export async function guestAddComment(
  token: string,
  page: number,
  x: number,
  y: number,
  body: string,
  box?: { w: number; h: number; style?: "box" | "highlight" },
  mentions: string[] = [],
  _internal?: boolean,
  at?: number | null,
  category?: string,
): Promise<Done> {
  const a = await access(token);
  if (!a) return { error: GONE };
  if (a.closed) return { error: "This proof is closed for comments." };
  const text = body.trim().slice(0, 4000);
  if (!text) return { error: "Write a comment first." };
  if (!(page >= 1 && page <= 2000 && x >= 0 && x <= 1 && y >= 0 && y <= 1)) return { error: "Place the pin on the proof." };
  const area = box && box.w > 0 && box.h > 0 ? { w: +Math.min(1 - x, box.w).toFixed(5), h: +Math.min(1 - y, box.h).toFixed(5) } : {};
  const { error } = await a.db.from("proof_comments").insert({
    version_id: a.latestId,
    guest_id: a.guest.id,
    page: Math.floor(page),
    x: +x.toFixed(5),
    y: +y.toFixed(5),
    body: text,
    mentions: await allowedMentions(a.proofId, mentions),
    category: asCategory(category) ?? "general",
    ...(typeof at === "number" && Number.isFinite(at) && at >= 0 ? { at_seconds: +at.toFixed(3) } : {}),
    ...area,
    ...(box?.style === "highlight" && "w" in area ? { style: "highlight" } : {}),
  });
  if (error) return { error: "Couldn't save the comment. Try again." };
  await a.db.from("proof_guest_log").insert({ guest_id: a.guest.id, proof_id: a.proofId, action: "commented", version_id: a.latestId });
  revalidatePath(`/review/${token}`);
  return {};
}

export async function guestReply(token: string, parentId: string, body: string, mentions: string[] = []): Promise<Done> {
  const a = await access(token);
  if (!a) return { error: GONE };
  if (a.closed) return { error: "This proof is closed for comments." };
  const text = body.trim().slice(0, 4000);
  if (!text) return { error: "Write a reply first." };
  const { data: parent } = await a.db
    .from("proof_comments")
    .select("id")
    .eq("id", parentId)
    .eq("version_id", a.latestId)
    .eq("internal", false)
    .is("parent_id", null)
    .maybeSingle();
  if (!parent) return { error: "That comment isn't available." };
  const { error } = await a.db.from("proof_comments").insert({ version_id: a.latestId, guest_id: a.guest.id, parent_id: parentId, body: text, mentions: await allowedMentions(a.proofId, mentions) });
  if (error) return { error: "Couldn't save the reply. Try again." };
  await a.db.from("proof_guest_log").insert({ guest_id: a.guest.id, proof_id: a.proofId, action: "commented", version_id: a.latestId });
  revalidatePath(`/review/${token}`);
  return {};
}

export async function guestDecide(token: string, decision: "approved" | "changes_requested"): Promise<Done> {
  const a = await access(token);
  if (!a) return { error: GONE };
  if (!a.guest.approver) return { error: "Your link is for comments only." };
  if (decision !== "approved" && decision !== "changes_requested") return { error: "Pick Approve or Request changes." };
  const { error } = await a.db.rpc("guest_decide_proof", { p_guest: a.guest.id, p_status: decision });
  if (error) return { error: error.message };
  revalidatePath(`/review/${token}`);
  return {};
}
