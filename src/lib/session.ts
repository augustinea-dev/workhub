import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { canEditTasks, canManageWork } from "@/lib/roles";
import type { Profile } from "@/lib/types";

/** The signed-in staff member, or a redirect to /login. Cached per request. */
export const requireProfile = cache(async (): Promise<Profile> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims.sub;
  if (!userId) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, email, full_name, role, active, weekly_hours")
    .eq("id", userId)
    .single();

  if (!profile || !profile.active) redirect("/login?error=inactive");
  return profile as Profile;
});

export async function requireAdmin(): Promise<Profile> {
  const profile = await requireProfile();
  if (profile.role !== "admin") redirect("/?error=" + encodeURIComponent("Admins only."));
  return profile;
}

export async function requireManager(): Promise<Profile> {
  const profile = await requireProfile();
  if (!canManageWork(profile.role)) redirect("/?error=" + encodeURIComponent("Admins and PMs only."));
  return profile;
}

export async function requireTaskEditor(): Promise<Profile> {
  const profile = await requireProfile();
  if (!canEditTasks(profile.role)) redirect("/?error=" + encodeURIComponent("Admins, PMs and CPs only."));
  return profile;
}
