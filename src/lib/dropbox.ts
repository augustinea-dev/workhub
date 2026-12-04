import { createServiceClient } from "@/lib/supabase/service";

const API = "https://api.dropboxapi.com/2";
const TOKEN_URL = "https://api.dropboxapi.com/oauth2/token";

export type DropboxStatus =
  | { state: "missing_setup"; missing: string[] }
  | { state: "disconnected" }
  | { state: "connected"; account_name: string; account_email: string | null; connected_at: string };

function appCredentials() {
  return { key: process.env.DROPBOX_APP_KEY ?? "", secret: process.env.DROPBOX_APP_SECRET ?? "" };
}

function basicAuth() {
  const { key, secret } = appCredentials();
  return `Basic ${Buffer.from(`${key}:${secret}`).toString("base64")}`;
}

export function authorizeUrl(redirectUri: string, state: string): string {
  const q = new URLSearchParams({
    client_id: appCredentials().key,
    response_type: "code",
    token_access_type: "offline",
    redirect_uri: redirectUri,
    state,
  });
  return `https://www.dropbox.com/oauth2/authorize?${q}`;
}

export async function dropboxStatus(): Promise<DropboxStatus> {
  const { key, secret } = appCredentials();
  const service = createServiceClient();
  const missing = [
    ...(key ? [] : ["DROPBOX_APP_KEY"]),
    ...(secret ? [] : ["DROPBOX_APP_SECRET"]),
    ...(service ? [] : ["SUPABASE_SECRET_KEY"]),
  ];
  if (missing.length || !service) return { state: "missing_setup", missing };
  const { data } = await service
    .from("dropbox_connection")
    .select("account_name, account_email, connected_at")
    .eq("id", true)
    .maybeSingle();
  return data ? { state: "connected", ...data } : { state: "disconnected" };
}

async function tokenRequest(body: Record<string, string>) {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { Authorization: basicAuth(), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
    cache: "no-store",
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error_description ?? json.error ?? `Dropbox sign-in failed (${res.status}).`);
  return json as { access_token: string; refresh_token?: string };
}

async function rpc<T>(token: string, path: string, args: unknown): Promise<{ ok: true; data: T } | { ok: false; summary: string }> {
  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
    cache: "no-store",
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text);
  } catch {}
  if (res.ok) return { ok: true, data: json as T };
  return { ok: false, summary: String(json.error_summary ?? (text || res.status)) };
}

/** Swaps the code from Dropbox's approval page for a refresh token and saves the connection. */
export async function saveConnection(code: string, redirectUri: string, profileId: string) {
  const service = createServiceClient();
  if (!service) throw new Error("Add SUPABASE_SECRET_KEY to .env.local first.");
  const tokens = await tokenRequest({ grant_type: "authorization_code", code, redirect_uri: redirectUri });
  if (!tokens.refresh_token) throw new Error("Dropbox didn't return a long-lived token. Try connecting again.");
  const account = await rpc<{ name: { display_name: string }; email: string }>(tokens.access_token, "/users/get_current_account", null);
  if (!account.ok) throw new Error(`Couldn't read the Dropbox account: ${account.summary}`);
  const { error } = await service.from("dropbox_connection").upsert({
    id: true,
    account_name: account.data.name.display_name,
    account_email: account.data.email,
    refresh_token: tokens.refresh_token,
    connected_by: profileId,
    connected_at: new Date().toISOString(),
  });
  if (error) throw new Error(error.message);
}

export async function removeConnection() {
  const service = createServiceClient();
  if (!service) throw new Error("Add SUPABASE_SECRET_KEY to .env.local first.");
  const { data } = await service.from("dropbox_connection").select("refresh_token").eq("id", true).maybeSingle();
  if (data) {
    try {
      const { access_token } = await tokenRequest({ grant_type: "refresh_token", refresh_token: data.refresh_token });
      await fetch(`${API}/auth/token/revoke`, { method: "POST", headers: { Authorization: `Bearer ${access_token}` } });
    } catch {}
  }
  const { error } = await service.from("dropbox_connection").delete().eq("id", true);
  if (error) throw new Error(error.message);
}

let cachedToken: { token: string; refresh: string; until: number } | null = null;

async function accessToken(): Promise<string> {
  const service = createServiceClient();
  if (!service) throw new Error("Dropbox isn't set up.");
  const { data } = await service.from("dropbox_connection").select("refresh_token").eq("id", true).maybeSingle();
  if (!data) throw new Error("Dropbox isn't connected.");
  if (cachedToken && cachedToken.refresh === data.refresh_token && cachedToken.until > Date.now()) return cachedToken.token;
  const { access_token } = await tokenRequest({ grant_type: "refresh_token", refresh_token: data.refresh_token });
  cachedToken = { token: access_token, refresh: data.refresh_token, until: Date.now() + 3 * 3600 * 1000 };
  return access_token;
}

function safeName(name: string): string {
  return name.replace(/[\\/:*?"<>|]/g, "-").replace(/[\s.]+$/, "").trim() || "Untitled";
}

/**
 * Creates `/<client>/<project name>` (inside the app folder for an App folder app), reusing it if it
 * already exists, and returns a share link to it.
 */
export async function createProjectFolder(projectName: string, clientName: string | null): Promise<string> {
  const token = await accessToken();
  const path = `/${safeName(clientName ?? "No client")}/${safeName(projectName)}`;
  const made = await rpc(token, "/files/create_folder_v2", { path, autorename: false });
  if (!made.ok && !made.summary.startsWith("path/conflict/folder")) throw new Error(made.summary);

  const link = await rpc<{ url: string }>(token, "/sharing/create_shared_link_with_settings", { path });
  if (link.ok) return link.data.url;
  if (!link.summary.startsWith("shared_link_already_exists")) throw new Error(link.summary);
  const existing = await rpc<{ links: { url: string }[] }>(token, "/sharing/list_shared_links", { path, direct_only: true });
  if (existing.ok && existing.data.links[0]) return existing.data.links[0].url;
  throw new Error("The folder was made, but its share link couldn't be found.");
}

export type DropboxFile = { id: string; name: string; path: string; folder: string; rev: string; size: number; modified: string };

type FileEntry = { ".tag": string; id: string; name: string; path_lower: string; path_display: string; rev: string; size: number; server_modified: string };

const toFile = (e: FileEntry, root: string): DropboxFile => ({
  id: e.id,
  name: e.name,
  path: e.path_display,
  folder: e.path_display.slice(root.length, e.path_display.length - e.name.length).replace(/^\/|\/$/g, ""),
  rev: e.rev,
  size: e.size,
  modified: e.server_modified,
});

export async function folderFromLink(url: string): Promise<{ lower: string; display: string } | null> {
  const token = await accessToken();
  const meta = await rpc<{ ".tag": string; path_lower?: string; name: string }>(token, "/sharing/get_shared_link_metadata", { url });
  if (!meta.ok || meta.data[".tag"] !== "folder" || !meta.data.path_lower) return null;
  const folder = await rpc<{ ".tag": string; path_display: string }>(token, "/files/get_metadata", { path: meta.data.path_lower });
  if (!folder.ok || folder.data[".tag"] !== "folder") return null;
  return { lower: meta.data.path_lower, display: folder.data.path_display };
}

export async function listFiles(folder: { lower: string; display: string }, keep: (name: string) => boolean, max = 500): Promise<DropboxFile[]> {
  const token = await accessToken();
  const files: DropboxFile[] = [];
  let page = await rpc<{ entries: FileEntry[]; cursor: string; has_more: boolean }>(token, "/files/list_folder", { path: folder.lower, recursive: true, limit: 2000 });
  for (let i = 0; i < 20; i++) {
    if (!page.ok) throw new Error(page.summary);
    for (const e of page.data.entries) if (e[".tag"] === "file" && keep(e.name)) files.push(toFile(e, folder.display));
    if (!page.data.has_more) break;
    page = await rpc(token, "/files/list_folder/continue", { cursor: page.data.cursor });
  }
  return files.sort((a, b) => b.modified.localeCompare(a.modified)).slice(0, max);
}

export async function fileById(id: string): Promise<(DropboxFile & { lower: string }) | null> {
  if (!/^id:[A-Za-z0-9_-]+$/.test(id)) return null;
  const token = await accessToken();
  const meta = await rpc<FileEntry>(token, "/files/get_metadata", { path: id });
  if (!meta.ok || meta.data[".tag"] !== "file") return null;
  return { ...toFile(meta.data, ""), lower: meta.data.path_lower };
}

const linkCache = new Map<string, { url: string; until: number }>();

export async function revisionLink(rev: string): Promise<string | null> {
  if (!/^[0-9a-f]{9,64}$/.test(rev)) return null;
  const hit = linkCache.get(rev);
  if (hit && hit.until > Date.now()) return hit.url;
  const token = await accessToken();
  const res = await rpc<{ link: string }>(token, "/files/get_temporary_link", { path: `rev:${rev}` });
  if (!res.ok) return null;
  linkCache.set(rev, { url: res.data.link, until: Date.now() + 3 * 3600 * 1000 });
  if (linkCache.size > 500) linkCache.delete(linkCache.keys().next().value as string);
  return res.data.link;
}
