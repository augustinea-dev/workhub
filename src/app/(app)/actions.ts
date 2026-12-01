"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ROLES } from "@/lib/roles";
import { requireAdmin, requireManager, requireProfile, requireTaskEditor } from "@/lib/session";
import { getPeople, getTeams } from "@/lib/data";
import { addDays, daysBetween, formatDate, isValidISODate, isWorkingDay } from "@/lib/dates";
import { authorizeUrl, createProjectFolder, dropboxStatus, removeConnection } from "@/lib/dropbox";
import { dropboxRedirectUri } from "@/lib/dropbox-redirect";
import { NOTIFICATION_KINDS, PROJECT_STATUSES, TASK_STATUSES, TIME_CATEGORY_KINDS } from "@/lib/types";

const CONFLICT =
  "Someone else changed this since you opened it. Their version is shown below — make your change again.";

// ---------- helpers ----------
function str(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v.trim() : "";
}
function opt(fd: FormData, key: string): string | null {
  return str(fd, key) || null;
}
function optDate(fd: FormData, key: string): string | null {
  const v = str(fd, key);
  return v && isValidISODate(v) ? v : null;
}
function int(fd: FormData, key: string): number {
  return Number.parseInt(str(fd, key), 10);
}
function safePath(p: string, fallback: string): string {
  return p.startsWith("/") && !p.startsWith("//") ? p : fallback;
}
function withParam(path: string, key: "error" | "notice", msg: string): string {
  const [rest, hash] = path.split("#");
  const [base, query] = rest.split("?");
  const params = new URLSearchParams(query);
  params.delete("error");
  params.delete("notice");
  params.set(key, msg);
  return `${base}?${params}${hash ? `#${hash}` : ""}`;
}
function fail(path: string, msg: string): never {
  redirect(withParam(path, "error", msg));
}
function done(path: string, msg?: string): never {
  revalidatePath("/", "layout");
  redirect(msg ? withParam(path, "notice", msg) : path);
}
function dropboxUrl(fd: FormData, path: string): string | null {
  const v = str(fd, "dropbox_url");
  if (!v) return null;
  if (!/^https:\/\/([a-z0-9-]+\.)*dropbox\.com\//i.test(v)) fail(path, "Paste a Dropbox link (it starts with https://www.dropbox.com/).");
  return v;
}
function oneOf<T extends string>(v: string, list: { value: T }[], fallback: T): T {
  return (list.find((o) => o.value === v)?.value ?? fallback) as T;
}

// ---------- clients ----------
function clientNaming(fd: FormData) {
  const month = Number.parseInt(str(fd, "fiscal_year_start_month"), 10);
  return {
    project_label: opt(fd, "project_label"),
    fiscal_year_start_month: month >= 2 && month <= 12 ? month : null,
  };
}

export async function createCompany(fd: FormData) {
  await requireManager();
  const name = str(fd, "name");
  if (!name) fail("/clients", "Enter a client name.");
  const supabase = await createClient();
  const { error } = await supabase.from("companies").insert({ name, ...clientNaming(fd) });
  if (error) fail("/clients", error.code === "23505" ? `${name} already exists.` : error.message);
  done("/clients", `Added ${name}.`);
}

export async function updateCompany(fd: FormData) {
  await requireManager();
  const name = str(fd, "name");
  if (!name) fail("/clients", "Client name can't be empty.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("companies")
    .update({ name, ...clientNaming(fd) })
    .eq("id", str(fd, "id"))
    .select("id");
  if (error) fail("/clients", error.code === "23505" ? `${name} already exists.` : error.message);
  if (!data?.length) fail("/clients", "Only Admins and PMs can change clients.");
  done("/clients", `Saved ${name}. Its projects' names are updated to match.`);
}

export async function setCompanyActive(fd: FormData) {
  await requireManager();
  const active = str(fd, "active") === "true";
  const supabase = await createClient();
  const { data, error } = await supabase.from("companies").update({ active }).eq("id", str(fd, "id")).select("name");
  if (error) fail("/clients", error.message);
  if (!data?.length) fail("/clients", "Only Admins and PMs can change clients.");
  done("/clients", active ? `${data[0].name} is active again.` : `${data[0].name} is inactive. Its projects are unchanged.`);
}

async function inactiveClient(supabase: Awaited<ReturnType<typeof createClient>>, companyId: string | null): Promise<string | null> {
  if (!companyId) return null;
  const { data } = await supabase.from("companies").select("name, active").eq("id", companyId).maybeSingle();
  return data && !data.active ? `${data.name} is inactive. Reactivate it on the Clients page first.` : null;
}

export async function deleteCompany(fd: FormData) {
  await requireAdmin();
  const supabase = await createClient();
  const { data, error } = await supabase.from("companies").delete().eq("id", str(fd, "id")).select("name");
  if (error) {
    fail("/clients", error.code === "23503" ? "This client still has projects. Move or delete them first." : error.message);
  }
  if (!data?.length) fail("/clients", "Only an admin can delete clients.");
  done("/clients", `Deleted ${data[0].name}.`);
}

// ---------- assignees ----------
function assigneeIdsFrom(fd: FormData): string[] {
  return [...new Set(fd.getAll("assignee_ids").map(String).filter(Boolean))];
}

/** Make a task's (or template task's) assignees exactly `ids`. */
async function syncAssignees(
  supabase: Awaited<ReturnType<typeof createClient>>,
  table: "task_assignees" | "template_task_assignees",
  key: "task_id" | "template_task_id",
  id: string,
  ids: string[],
): Promise<string | null> {
  const { data: current, error } = await supabase.from(table).select("profile_id").eq(key, id);
  if (error) return error.message;
  const now = (current ?? []).map((r) => r.profile_id as string);
  const gone = now.filter((x) => !ids.includes(x));
  const added = ids.filter((x) => !now.includes(x));
  if (gone.length) {
    const { error: e } = await supabase.from(table).delete().eq(key, id).in("profile_id", gone);
    if (e) return e.message;
  }
  if (added.length) {
    const { error: e } = await supabase.from(table).insert(added.map((profile_id) => ({ [key]: id, profile_id })));
    if (e) return e.message;
  }
  return null;
}

/** Make a task's (or template task's) open role slots match `roleIds`, counting repeats. */
async function syncRoleSlots(
  supabase: Awaited<ReturnType<typeof createClient>>,
  table: "task_role_slots" | "template_task_role_slots",
  key: "task_id" | "template_task_id",
  id: string,
  roleIds: string[],
): Promise<string | null> {
  const { data: current, error } = await supabase.from(table).select("id, role_id").eq(key, id);
  if (error) return error.message;
  const want = new Map<string, number>();
  for (const r of roleIds) want.set(r, (want.get(r) ?? 0) + 1);
  const remove: string[] = [];
  for (const slot of current ?? []) {
    const left = want.get(slot.role_id) ?? 0;
    if (left > 0) want.set(slot.role_id, left - 1);
    else remove.push(slot.id);
  }
  if (remove.length) {
    const { error: e } = await supabase.from(table).delete().in("id", remove);
    if (e) return e.message;
  }
  const add = [...want.entries()].flatMap(([role_id, n]) => Array.from({ length: n }, () => ({ [key]: id, role_id })));
  if (add.length) {
    const { error: e } = await supabase.from(table).insert(add);
    if (e) return e.message;
  }
  return null;
}

async function dueDateClash(
  supabase: Awaited<ReturnType<typeof createClient>>,
  due: string | null,
  people: string[],
  checkClosure: boolean,
): Promise<string | null> {
  if (!due) return null;
  if (checkClosure) {
    const { data: hol } = await supabase.from("holidays").select("name").eq("day", due).maybeSingle();
    if (hol) return `${formatDate(due)} is an office closure (${hol.name}). Pick another due date.`;
  }
  if (!people.length) return null;
  const [{ data: off }, { data: who }] = await Promise.all([
    supabase.from("time_entries").select("user_id, hours, category:time_categories!inner(name, kind)").eq("work_date", due).in("user_id", people).eq("category.kind", "time_off"),
    supabase.from("profiles").select("id, full_name, weekly_hours").in("id", people),
  ]);
  const out: string[] = [];
  for (const p of who ?? []) {
    const rows = ((off ?? []) as unknown as { user_id: string; hours: number | string; category: { name: string } }[]).filter((r) => r.user_id === p.id);
    const hours = rows.reduce((n, r) => n + Number(r.hours), 0);
    const daily = Number(p.weekly_hours ?? 40) / 5;
    if (rows.length && hours >= daily - 0.005) out.push(`${p.full_name} is out on ${formatDate(due)} (${[...new Set(rows.map((r) => r.category.name))].join(", ")})`);
  }
  return out.length ? `${out.join("; ")}. Pick another due date.` : null;
}

function roleSlotIdsFrom(fd: FormData): string[] {
  return fd.getAll("role_slot_ids").map(String).filter(Boolean);
}

// ---------- job roles ----------
export async function takeRoleTask(fd: FormData) {
  const me = await requireProfile();
  const back = safePath(str(fd, "redirect_to"), "/");
  const supabase = await createClient();
  const { data: slot } = await supabase.from("task_role_slots").select("task:tasks(due_date)").eq("id", str(fd, "slot_id")).maybeSingle();
  const clash = await dueDateClash(supabase, (slot?.task as unknown as { due_date: string | null } | null)?.due_date ?? null, [me.id], false);
  if (clash) fail(back, clash);
  const { data, error } = await supabase.rpc("take_role_task", { p_slot: str(fd, "slot_id") });
  if (error || !data) fail(back, error?.message ?? "Couldn't take that work.");
  done(back, "It's yours. The task is now on your My Work.");
}

export async function assignRoleSlot(fd: FormData) {
  await requireTaskEditor();
  const back = safePath(str(fd, "redirect_to"), "/");
  const person = str(fd, "profile_id");
  if (!person) fail(back, "Pick someone to fill the role.");
  const supabase = await createClient();
  const { data: slot } = await supabase.from("task_role_slots").select("task:tasks(due_date)").eq("id", str(fd, "slot_id")).maybeSingle();
  const clash = await dueDateClash(supabase, (slot?.task as unknown as { due_date: string | null } | null)?.due_date ?? null, [person], false);
  if (clash) fail(back, clash);
  const { error } = await supabase.rpc("assign_role_slot", { p_slot: str(fd, "slot_id"), p_profile: person });
  if (error) fail(back, error.message);
  done(back, "Role filled.");
}

export async function saveJobRole(fd: FormData) {
  await requireAdmin();
  const name = str(fd, "name");
  if (!name) fail("/admin", "Give the role a name.");
  const row = { name, active: str(fd, "active") === "on" };
  const supabase = await createClient();
  const id = str(fd, "id");
  const { error } = id
    ? await supabase.from("job_roles").update(row).eq("id", id)
    : await supabase.from("job_roles").insert(row);
  if (error) fail("/admin", error.code === "23505" ? `${name} already exists.` : error.message);
  done("/admin", `Saved the ${name} role.`);
}

export async function addHoliday(fd: FormData) {
  await requireAdmin();
  const back = "/admin#holidays";
  const from = optDate(fd, "day");
  const to = optDate(fd, "to") ?? from;
  const name = str(fd, "name");
  if (!from || !to || !name) fail(back, "Pick a date and give the holiday a name.");
  if (to < from) fail(back, "The end date can't be before the start date.");
  if (daysBetween(from, to) > 31) fail(back, "Add up to a month at a time.");
  const days: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) if (isWorkingDay(d)) days.push(d);
  if (!days.length) fail(back, "Those dates are all on a weekend, which is never a working day.");
  const supabase = await createClient();
  const { data: existing } = await supabase.from("holidays").select("day").in("day", days);
  const taken = new Set((existing ?? []).map((h) => h.day as string));
  const fresh = days.filter((d) => !taken.has(d));
  if (!fresh.length) fail(back, "Those days are already holidays.");
  const { error } = await supabase.from("holidays").insert(fresh.map((day) => ({ day, name })));
  if (error) fail(back, error.message);
  const skipped = taken.size ? ` ${taken.size} ${taken.size === 1 ? "day was" : "days were"} already a holiday and left as is.` : "";
  done(back, `Added ${name} (${fresh.length} ${fresh.length === 1 ? "day" : "days"}).${skipped}`);
}

export async function saveTimeCategory(fd: FormData) {
  await requireAdmin();
  const back = "/admin#general-time";
  const name = str(fd, "name");
  const group_name = str(fd, "group_name") === "Non-Client" ? "Non-Client" : "Agency";
  const kind = oneOf(str(fd, "kind"), TIME_CATEGORY_KINDS, "work");
  if (!name) fail(back, "Give the item a name.");
  const row = { name, group_name, kind, active: str(fd, "active") === "on" };
  const supabase = await createClient();
  const id = str(fd, "id");
  const { error } = id
    ? await supabase.from("time_categories").update(row).eq("id", id)
    : await supabase.from("time_categories").insert({ ...row, sort_order: 100 });
  if (error) fail(back, error.code === "23505" ? `${name} already exists.` : error.message);
  done(back, `Saved ${group_name}: ${name}.`);
}

export async function deleteHoliday(fd: FormData) {
  await requireAdmin();
  const ids = fd.getAll("id").filter((v): v is string => typeof v === "string" && !!v);
  if (!ids.length) fail("/admin#holidays", "Nothing to remove.");
  const supabase = await createClient();
  const { error } = await supabase.from("holidays").delete().in("id", ids);
  if (error) fail("/admin#holidays", error.message);
  done("/admin#holidays", "Holiday removed.");
}

// ---------- teams (admin) ----------
export async function saveTeam(fd: FormData) {
  await requireAdmin();
  const name = str(fd, "name");
  if (!name) fail("/admin", "Give the team a name.");
  const row = { name, manager_id: opt(fd, "manager_id"), active: str(fd, "active") === "on" };
  const supabase = await createClient();
  const existing = str(fd, "id");
  const { data, error } = existing
    ? await supabase.from("teams").update(row).eq("id", existing).select("id").single()
    : await supabase.from("teams").insert(row).select("id").single();
  if (error || !data) fail("/admin", error?.code === "23505" ? `${name} already exists.` : error?.message ?? "Couldn't save the team.");
  const members = [...new Set(fd.getAll("member_ids").map(String).filter(Boolean))];
  const { data: current } = await supabase.from("team_members").select("profile_id").eq("team_id", data.id);
  const now = (current ?? []).map((m) => m.profile_id as string);
  const gone = now.filter((x) => !members.includes(x));
  const added = members.filter((x) => !now.includes(x));
  if (gone.length) {
    const { error: e } = await supabase.from("team_members").delete().eq("team_id", data.id).in("profile_id", gone);
    if (e) fail("/admin", e.message);
  }
  if (added.length) {
    const { error: e } = await supabase.from("team_members").insert(added.map((profile_id) => ({ team_id: data.id, profile_id })));
    if (e) fail("/admin", e.message);
  }
  done("/admin", `Saved ${name}.`);
}

// ---------- notification settings ----------
export async function saveNotificationSettings(fd: FormData) {
  const me = await requireProfile();
  const rows = NOTIFICATION_KINDS.filter((k) => !k.locked).map((k) => ({
    profile_id: me.id,
    kind: k.kind,
    in_app: str(fd, k.kind) === "on",
    updated_at: new Date().toISOString(),
  }));
  const supabase = await createClient();
  const { error } = await supabase.from("notification_preferences").upsert(rows);
  if (error) fail("/settings", error.message);
  done("/settings", "Notification settings saved.");
}

// ---------- settings (admin) ----------
export async function updateNextReference(fd: FormData) {
  await requireAdmin();
  const next = Number.parseInt(str(fd, "next_reference_number"), 10);
  if (!Number.isInteger(next) || next <= 0) fail("/admin", "Enter a whole number.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("workhub_settings")
    .update({ next_reference_number: next })
    .eq("id", true)
    .select("next_reference_number");
  if (error) fail("/admin", error.message);
  if (!data?.length) fail("/admin", "Only an admin can change settings.");
  done("/admin", `New projects will start at ${next}.`);
}

export async function saveWorkType(fd: FormData) {
  await requireAdmin();
  const name = str(fd, "name");
  if (!name) fail("/admin", "Give the project type a name.");
  const row = { name, active: str(fd, "active") === "on" };
  const supabase = await createClient();
  const id = str(fd, "id");
  const { error } = id
    ? await supabase.from("work_types").update(row).eq("id", id)
    : await supabase.from("work_types").insert(row);
  if (error) fail("/admin", error.code === "23505" ? `${name} already exists.` : error.message);
  done("/admin", `Saved project type ${name}.`);
}

export async function saveProjectType(fd: FormData) {
  await requireAdmin();
  const existing = str(fd, "existing");
  const code = existing || str(fd, "code");
  const label = str(fd, "label") || code;
  if (!/^[A-Za-z0-9]+$/.test(code)) fail("/admin", "A name suffix is letters and numbers only, like TA or Monthly.");
  const row = {
    code,
    label,
    description: opt(fd, "description"),
    active: str(fd, "active") === "on",
  };
  const supabase = await createClient();
  const { error } = existing
    ? await supabase.from("project_types").update(row).eq("code", existing)
    : await supabase.from("project_types").insert(row);
  if (error) fail("/admin", error.code === "23505" ? `${code} already exists.` : error.message);
  done("/admin", `Saved name suffix ${code}.`);
}

// ---------- projects ----------
/** The parts the database builds a project's name from. */
function namingFields(fd: FormData) {
  return {
    title: str(fd, "title"),
    project_type: opt(fd, "project_type"),
    name_on_project: opt(fd, "name_on_project"),
    billing_year: opt(fd, "billing_year"),
    cost_code: opt(fd, "cost_code"),
  };
}

export async function createProject(fd: FormData) {
  const me = await requireManager();
  const naming = namingFields(fd);
  if (!naming.title) fail("/projects", "Enter a project title.");
  const supabase = await createClient();
  const inactive = await inactiveClient(supabase, opt(fd, "company_id"));
  if (inactive) fail("/projects", inactive);
  if (str(fd, "template_id")) return createProjectFromTemplate(fd, me.id);
  const workType = opt(fd, "work_type_id");
  if (!workType) fail("/projects", "Pick a project type.");
  const dropbox_url = dropboxUrl(fd, "/projects");
  const { data, error } = await supabase
    .from("projects")
    .insert({
      ...naming,
      dropbox_url,
      name: naming.title,
      work_type_id: workType,
      company_id: opt(fd, "company_id"),
      owner_id: opt(fd, "owner_id") ?? me.id,
      start_date: optDate(fd, "start_date"),
      due_date: optDate(fd, "due_date"),
      status: "active",
      billable: str(fd, "billable") === "on",
    })
    .select("id")
    .single();
  if (error || !data) fail("/projects", error?.message ?? "Couldn't create the project.");
  const folderError = dropbox_url ? null : await linkDropboxFolder(data.id);
  if (folderError) fail(`/projects/${data.id}`, `Project created, but the Dropbox folder couldn't be made: ${folderError}`);
  done(`/projects/${data.id}`, "Project created.");
}

async function createProjectFromTemplate(fd: FormData, ownerFallback: string) {
  const naming = namingFields(fd);
  const start = optDate(fd, "start_date");
  if (!start) fail("/projects", "Pick a start date so the template's task dates can be worked out.");
  const dropbox_url = dropboxUrl(fd, "/projects");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_project_from_template", {
    p_template: str(fd, "template_id"),
    p_name: naming.title,
    p_company: opt(fd, "company_id"),
    p_owner: opt(fd, "owner_id") ?? ownerFallback,
    p_start: start,
    p_due: optDate(fd, "due_date"),
    p_work_type: opt(fd, "work_type_id"),
  });
  if (error || !data) fail("/projects", error?.message ?? "Couldn't create the project.");
  const { error: namingError } = await supabase
    .from("projects")
    .update({ ...naming, dropbox_url, billable: str(fd, "billable") === "on" })
    .eq("id", data);
  if (namingError) fail(`/projects/${data}`, `Project created, but its name couldn't be set: ${namingError.message}`);
  const folderError = dropbox_url ? null : await linkDropboxFolder(data);
  if (folderError) fail(`/projects/${data}`, `Project created, but the Dropbox folder couldn't be made: ${folderError}`);
  done(`/projects/${data}`, "Project created from the template.");
}

export async function saveProjectAsTemplate(fd: FormData) {
  await requireManager();
  const projectId = str(fd, "project_id");
  const name = str(fd, "name");
  if (!name) fail(`/projects/${projectId}`, "Give the template a name.");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_template_from_project", { p_project: projectId, p_name: name });
  if (error || !data) fail(`/projects/${projectId}`, error?.message ?? "Couldn't save the template.");
  done(`/templates/${data}`, "Template saved. Check the days and assignees below.");
}

export async function updateProject(fd: FormData) {
  await requireManager();
  const id = str(fd, "id");
  const path = `/projects/${id}`;
  const locked = str(fd, "name_locked") === "on";
  const naming = namingFields(fd);
  const name = str(fd, "name");
  if (locked ? !name : !naming.title) fail(path, locked ? "Project name can't be empty." : "Project title can't be empty.");
  const refText = str(fd, "reference_number");
  const reference = refText ? Number.parseInt(refText, 10) : null;
  if (refText && !(Number.isInteger(reference) && reference! > 0)) fail(path, "Reference number must be a whole number.");
  const dropbox_url = dropboxUrl(fd, path);
  const supabase = await createClient();
  const { data: current } = await supabase.from("projects").select("company_id, status").eq("id", id).maybeSingle();
  const closed = (v: string | undefined) => v === "complete" || v === "cancelled";
  const nextStatus = oneOf(str(fd, "status"), PROJECT_STATUSES, "active");
  if (closed(current?.status) && closed(nextStatus)) {
    const { data, error } = await supabase
      .from("projects")
      .update({ status: nextStatus, name_locked: locked, ...(locked ? { name } : {}) })
      .eq("id", id)
      .eq("version", int(fd, "version"))
      .select("id");
    if (error) fail(path, error.message);
    if (!data?.length) fail(path, CONFLICT);
    done(path, "Project saved. Only the status and custom name change while it's closed.");
  }
  if (opt(fd, "company_id") !== (current?.company_id ?? null)) {
    const inactive = await inactiveClient(supabase, opt(fd, "company_id"));
    if (inactive) fail(path, inactive);
  }
  const { data, error } = await supabase
    .from("projects")
    .update({
      ...naming,
      ...(reference ? { reference_number: reference } : {}),
      name_locked: locked,
      ...(locked ? { name } : {}),
      company_id: opt(fd, "company_id"),
      owner_id: opt(fd, "owner_id"),
      ...(opt(fd, "work_type_id") ? { work_type_id: opt(fd, "work_type_id") } : {}),
      status: oneOf(str(fd, "status"), PROJECT_STATUSES, "active"),
      start_date: optDate(fd, "start_date"),
      due_date: optDate(fd, "due_date"),
      description: opt(fd, "description"),
      dropbox_url,
      billable: str(fd, "billable") === "on",
    })
    .eq("id", id)
    .eq("version", int(fd, "version"))
    .select("id");
  if (error) fail(path, error.code === "23505" ? "That reference number is already used by another project." : error.message);
  if (!data?.length) fail(path, CONFLICT);
  done(path, "Project saved.");
}

/** Makes the project's Dropbox folder and saves its link. Returns an error message, or null when done or Dropbox isn't connected. */
async function linkDropboxFolder(projectId: string): Promise<string | null> {
  if ((await dropboxStatus()).state !== "connected") return null;
  const supabase = await createClient();
  const { data: project } = await supabase
    .from("projects")
    .select("name, company:companies(name)")
    .eq("id", projectId)
    .single<{ name: string; company: { name: string } | null }>();
  if (!project) return "the project couldn't be found.";
  let url: string;
  try {
    url = await createProjectFolder(project.name, project.company?.name ?? null);
  } catch (e) {
    return e instanceof Error ? e.message : "Dropbox didn't respond.";
  }
  const { error } = await supabase.from("projects").update({ dropbox_url: url }).eq("id", projectId);
  return error ? error.message : null;
}

export async function makeDropboxFolder(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  const path = `/projects/${id}`;
  if ((await dropboxStatus()).state !== "connected") fail(path, "Connect Dropbox on the Admin page first.");
  const folderError = await linkDropboxFolder(id);
  if (folderError) fail(path, `The Dropbox folder couldn't be made: ${folderError}`);
  done(path, "Dropbox folder created and linked.");
}

export async function connectDropbox() {
  await requireAdmin();
  if ((await dropboxStatus()).state === "missing_setup") fail("/admin", "Dropbox isn't set up yet. See the Dropbox card.");
  const state = randomBytes(16).toString("hex");
  (await cookies()).set("dropbox_state", state, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 600, path: "/" });
  redirect(authorizeUrl(await dropboxRedirectUri(), state));
}

export async function disconnectDropbox() {
  await requireAdmin();
  try {
    await removeConnection();
  } catch (e) {
    fail("/admin", e instanceof Error ? e.message : "Couldn't disconnect Dropbox.");
  }
  done("/admin", "Dropbox disconnected. Existing folder links still work.");
}

export async function deleteProject(fd: FormData) {
  await requireAdmin();
  const id = str(fd, "id");
  const supabase = await createClient();
  const { error } = await supabase.from("projects").delete().eq("id", id);
  if (error) fail(`/projects/${id}`, error.message);
  done("/projects", "Project deleted.");
}

// ---------- tasks ----------
export async function createTask(fd: FormData) {
  await requireTaskEditor();
  const projectId = str(fd, "project_id");
  const back = safePath(str(fd, "redirect_to"), `/projects/${projectId}`);
  const title = str(fd, "title");
  if (!title) fail(back, "Enter a task title.");
  const startDate = optDate(fd, "start_date");
  const dueDate = optDate(fd, "due_date");
  if (startDate && dueDate && startDate > dueDate) fail(back, "Start date can't be after the due date.");
  const parentId = opt(fd, "parent_task_id");
  const isMilestone = !parentId && str(fd, "is_milestone") === "on";
  const supabase = await createClient();
  const clash = await dueDateClash(supabase, dueDate, assigneeIdsFrom(fd), true);
  if (clash) fail(back, clash);
  const { data: created, error } = await supabase
    .from("tasks")
    .insert({
      project_id: projectId,
      parent_task_id: parentId,
      title,
      start_date: startDate,
      due_date: dueDate,
      estimate_hours: Number.parseFloat(str(fd, "estimate_hours")) >= 0 ? Number.parseFloat(str(fd, "estimate_hours")) : null,
      is_milestone: isMilestone,
      milestone_id: isMilestone || parentId ? null : opt(fd, "milestone_id"),
    })
    .select("id")
    .single();
  if (error || !created) fail(back, error?.message ?? "Couldn't add the task.");
  let assignError: string | null = null;
  if (parentId) {
    const { data: moved } = await supabase.from("task_assignees").select("profile_id").eq("task_id", created.id);
    const have = (moved ?? []).map((a) => a.profile_id as string);
    assignError = await syncAssignees(supabase, "task_assignees", "task_id", created.id, [...new Set([...have, ...assigneeIdsFrom(fd)])]);
    const { data: slots } = await supabase.from("task_role_slots").select("role_id").eq("task_id", created.id);
    assignError ??= await syncRoleSlots(supabase, "task_role_slots", "task_id", created.id, [...(slots ?? []).map((r) => r.role_id as string), ...roleSlotIdsFrom(fd)]);
  } else {
    assignError =
      (await syncAssignees(supabase, "task_assignees", "task_id", created.id, assigneeIdsFrom(fd))) ??
      (await syncRoleSlots(supabase, "task_role_slots", "task_id", created.id, roleSlotIdsFrom(fd)));
  }
  if (assignError) fail(back, `Added “${title}”, but its assignees couldn't be saved: ${assignError}`);
  done(back, `Added “${title}”.`);
}

export async function updateTask(fd: FormData) {
  await requireTaskEditor();
  const id = str(fd, "id");
  const path = `/tasks/${id}`;
  const title = str(fd, "title");
  if (!title) fail(path, "Task title can't be empty.");
  const startDate = optDate(fd, "start_date");
  const dueDate = optDate(fd, "due_date");
  if (startDate && dueDate && startDate > dueDate) fail(path, "Start date can't be after the due date.");
  const estimate = Number.parseFloat(str(fd, "estimate_hours"));
  const isMilestone = str(fd, "is_milestone") === "on";
  const supabase = await createClient();
  const { data: before } = await supabase.from("tasks").select("due_date, parent_task_id, task_assignees(profile_id)").eq("id", id).maybeSingle();
  const newParent = fd.has("parent_task_id") ? opt(fd, "parent_task_id") : undefined;
  const parentChanged = newParent !== undefined && newParent !== (before?.parent_task_id ?? null);
  const people = assigneeIdsFrom(fd);
  const dueChanged = (before?.due_date ?? null) !== dueDate;
  const had = ((before?.task_assignees ?? []) as { profile_id: string }[]).map((a) => a.profile_id);
  const clash = await dueDateClash(supabase, dueDate, dueChanged ? people : people.filter((x) => !had.includes(x)), dueChanged);
  if (clash) fail(path, clash);
  const { data, error } = await supabase
    .from("tasks")
    .update({
      title,
      description: opt(fd, "description"),
      status: oneOf(str(fd, "status"), TASK_STATUSES, "todo"),
      start_date: startDate,
      due_date: dueDate,
      estimate_hours: Number.isFinite(estimate) && estimate >= 0 ? estimate : null,
      is_milestone: isMilestone,
      milestone_id: isMilestone ? null : opt(fd, "milestone_id"),
      ...(parentChanged ? { parent_task_id: newParent } : {}),
    })
    .eq("id", id)
    .eq("version", int(fd, "version"))
    .select("id");
  if (error) fail(path, error.message);
  if (!data?.length) fail(path, CONFLICT);
  let assignError: string | null = null;
  if (parentChanged) {
    const { data: now } = await supabase.from("task_assignees").select("profile_id").eq("task_id", id);
    const { data: slots } = await supabase.from("task_role_slots").select("role_id").eq("task_id", id);
    const arrivedPeople = (now ?? []).map((a) => a.profile_id as string).filter((x) => !had.includes(x));
    assignError = await syncAssignees(supabase, "task_assignees", "task_id", id, [...new Set([...people, ...arrivedPeople])]);
    const wanted = roleSlotIdsFrom(fd);
    const extra = [...(slots ?? []).map((r) => r.role_id as string)];
    for (const r of wanted) {
      const k = extra.indexOf(r);
      if (k >= 0) extra.splice(k, 1);
    }
    assignError ??= await syncRoleSlots(supabase, "task_role_slots", "task_id", id, [...wanted, ...extra]);
  } else {
    assignError =
      (await syncAssignees(supabase, "task_assignees", "task_id", id, people)) ??
      (await syncRoleSlots(supabase, "task_role_slots", "task_id", id, roleSlotIdsFrom(fd)));
  }
  if (assignError) fail(path, `Task saved, but its assignees couldn't be saved: ${assignError}`);
  done(path, "Task saved.");
}

export async function moveTaskInList(fd: FormData) {
  await requireTaskEditor();
  const id = str(fd, "id");
  const back = safePath(str(fd, "redirect_to"), "/projects");
  const up = str(fd, "direction") === "up";
  const supabase = await createClient();
  const { data: t } = await supabase.from("tasks").select("project_id, parent_task_id, milestone_id, is_milestone").eq("id", id).maybeSingle();
  if (!t || t.is_milestone) fail(back, "That task can't be moved.");
  let q = supabase.from("tasks").select("id, sort_order").eq("project_id", t.project_id).eq("is_milestone", false);
  q = t.parent_task_id ? q.eq("parent_task_id", t.parent_task_id) : q.is("parent_task_id", null);
  if (!t.parent_task_id) q = t.milestone_id ? q.eq("milestone_id", t.milestone_id) : q.is("milestone_id", null);
  const { data: sibs, error } = await q.order("sort_order").order("created_at");
  if (error) fail(back, error.message);
  const was = new Map((sibs ?? []).map((x) => [x.id as string, Number(x.sort_order)]));
  const order = [...was.keys()];
  const i = order.indexOf(id);
  const j = up ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= order.length) done(back);
  [order[i], order[j]] = [order[j], order[i]];
  const changes = order.map((taskId, k) => ({ taskId, sort: (k + 1) * 1000 })).filter((c) => was.get(c.taskId) !== c.sort);
  const results = await Promise.all(changes.map((c) => supabase.from("tasks").update({ sort_order: c.sort }).eq("id", c.taskId)));
  const failed = results.find((r) => r.error);
  if (failed?.error) fail(back, failed.error.message);
  done(back);
}

/**
 * Quick status change from a list; same version check as the full edit.
 * Admins, PMs and CPs can change any task; Users only tasks they're assigned to (enforced by RLS).
 */
export async function setTaskStatus(fd: FormData) {
  await requireProfile();
  const back = safePath(str(fd, "redirect_to"), "/");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tasks")
    .update({ status: oneOf(str(fd, "status"), TASK_STATUSES, "todo") })
    .eq("id", str(fd, "id"))
    .eq("version", int(fd, "version"))
    .select("id");
  if (error) fail(back, error.message);
  if (!data?.length) {
    fail(back, "That task was just changed by someone else, or isn't assigned to you. The list is refreshed — try again.");
  }
  done(back);
}

/** Board move: same rules as setTaskStatus, but returns a result so the card can snap back. */
export async function moveTask(id: string, version: number, status: string): Promise<{ error?: string }> {
  await requireProfile();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tasks")
    .update({ status: oneOf(status, TASK_STATUSES, "todo") })
    .eq("id", id)
    .eq("version", version)
    .select("id");
  if (error) return { error: error.message };
  if (!data?.length) {
    return { error: "That task was just changed by someone else, or isn't assigned to you. The board is refreshed, try again." };
  }
  revalidatePath("/", "layout");
  return {};
}

export async function deleteTask(fd: FormData) {
  await requireTaskEditor();
  const id = str(fd, "id");
  const projectId = str(fd, "project_id");
  const supabase = await createClient();
  const { data, error } = await supabase.from("tasks").delete().eq("id", id).select("id");
  if (error) fail(`/tasks/${id}`, error.message);
  if (!data?.length) fail(`/tasks/${id}`, "Only Admins, PMs and CPs can delete tasks.");
  done(`/projects/${projectId}`, "Task deleted.");
}

// ---------- templates (admin) ----------
function templateTaskFields(fd: FormData, back: string) {
  const title = str(fd, "title");
  if (!title) fail(back, "Enter a task title.");
  const kind = str(fd, "kind");
  const out: Record<string, unknown> = {
    title,
    description: opt(fd, "description"),
    is_milestone: kind === "milestone",
    milestone_id: kind.startsWith("in:") ? kind.slice(3) : null,
  };
  if (fd.has("parent_id")) out.parent_id = opt(fd, "parent_id");
  if (fd.has("start_day")) {
    const startDay = int(fd, "start_day");
    if (!Number.isInteger(startDay) || startDay < 0) fail(back, "Start day must be 0 or more.");
    out.start_day = startDay;
  }
  if (fd.has("duration_days")) {
    const duration = Number.parseFloat(str(fd, "duration_days"));
    if (!Number.isFinite(duration) || duration < 0 || Math.round(duration * 2) !== duration * 2) fail(back, "Duration must be 0 or more, in half days.");
    out.duration_days = duration;
  }
  if (fd.has("estimate_hours")) {
    const estimate = Number.parseFloat(str(fd, "estimate_hours"));
    out.estimate_hours = Number.isFinite(estimate) && estimate >= 0 ? estimate : null;
  }
  return out as { title: string } & Record<string, unknown>;
}

async function keepMovedTemplateWork(
  supabase: Awaited<ReturnType<typeof createClient>>,
  id: string,
  formPeople: string[],
  formRoles: string[],
  hadPeople: string[] = [],
): Promise<string | null> {
  const { data: now } = await supabase.from("template_task_assignees").select("profile_id").eq("template_task_id", id);
  const arrived = (now ?? []).map((a) => a.profile_id as string).filter((x) => !hadPeople.includes(x));
  const e = await syncAssignees(supabase, "template_task_assignees", "template_task_id", id, [...new Set([...formPeople, ...arrived])]);
  if (e) return e;
  const { data: slots } = await supabase.from("template_task_role_slots").select("role_id").eq("template_task_id", id);
  const extra = (slots ?? []).map((r) => r.role_id as string);
  for (const r of formRoles) {
    const k = extra.indexOf(r);
    if (k >= 0) extra.splice(k, 1);
  }
  return syncRoleSlots(supabase, "template_task_role_slots", "template_task_id", id, [...formRoles, ...extra]);
}

export async function createTemplate(fd: FormData) {
  await requireManager();
  const name = str(fd, "name");
  if (!name) fail("/templates", "Give the template a name.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("project_templates")
    .insert({ name, description: opt(fd, "description"), work_type_id: opt(fd, "work_type_id") })
    .select("id")
    .single();
  if (error || !data) fail("/templates", error?.message ?? "Couldn't create the template.");
  done(`/templates/${data.id}`, "Template created. Add its tasks below.");
}

export async function updateTemplate(fd: FormData) {
  await requireManager();
  const id = str(fd, "id");
  const back = `/templates/${id}`;
  const name = str(fd, "name");
  if (!name) fail(back, "Template name can't be empty.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("project_templates")
    .update({ name, description: opt(fd, "description"), work_type_id: opt(fd, "work_type_id") })
    .eq("id", id)
    .eq("version", int(fd, "version"))
    .select("id");
  if (error) fail(back, error.message);
  if (!data?.length) fail(back, CONFLICT);
  done(back, "Template saved.");
}

export async function deleteTemplate(fd: FormData) {
  await requireManager();
  const supabase = await createClient();
  const { error } = await supabase.from("project_templates").delete().eq("id", str(fd, "id"));
  if (error) fail(`/templates/${str(fd, "id")}`, error.message);
  done("/templates", "Template deleted. Projects already created from it are unchanged.");
}

export async function createTemplateTask(fd: FormData) {
  await requireManager();
  const templateId = str(fd, "template_id");
  const back = `/templates/${templateId}`;
  const fields = templateTaskFields(fd, back);
  const supabase = await createClient();
  const { data: created, error } = await supabase
    .from("template_tasks")
    .insert({ template_id: templateId, ...fields })
    .select("id")
    .single();
  if (error || !created) fail(back, error?.message ?? "Couldn't add the task.");
  const assignError = fields.parent_id
    ? await keepMovedTemplateWork(supabase, created.id, assigneeIdsFrom(fd), roleSlotIdsFrom(fd))
    : ((await syncAssignees(supabase, "template_task_assignees", "template_task_id", created.id, assigneeIdsFrom(fd))) ??
      (await syncRoleSlots(supabase, "template_task_role_slots", "template_task_id", created.id, roleSlotIdsFrom(fd))));
  if (assignError) fail(back, `Added “${fields.title}”, but its assignees couldn't be saved: ${assignError}`);
  done(back, `Added “${fields.title}”.`);
}

export async function updateTemplateTask(fd: FormData) {
  await requireManager();
  const back = `/templates/${str(fd, "template_id")}`;
  const fields = templateTaskFields(fd, back);
  const id = str(fd, "id");
  const supabase = await createClient();
  const { data: before } = await supabase.from("template_tasks").select("parent_id, template_task_assignees(profile_id)").eq("id", id).maybeSingle();
  const parentChanged = "parent_id" in fields && fields.parent_id !== (before?.parent_id ?? null);
  const { data, error } = await supabase
    .from("template_tasks")
    .update(parentChanged ? fields : { ...fields, parent_id: undefined })
    .eq("id", id)
    .eq("version", int(fd, "version"))
    .select("id");
  if (error) fail(back, error.message);
  if (!data?.length) fail(back, CONFLICT);
  const had = ((before?.template_task_assignees ?? []) as { profile_id: string }[]).map((a) => a.profile_id);
  const isParentNow = !fd.has("start_day");
  const assignError = isParentNow
    ? null
    : parentChanged
      ? await keepMovedTemplateWork(supabase, id, assigneeIdsFrom(fd), roleSlotIdsFrom(fd), had)
      : ((await syncAssignees(supabase, "template_task_assignees", "template_task_id", id, assigneeIdsFrom(fd))) ??
        (await syncRoleSlots(supabase, "template_task_role_slots", "template_task_id", id, roleSlotIdsFrom(fd))));
  if (assignError) fail(back, `Saved “${fields.title}”, but its assignees couldn't be saved: ${assignError}`);
  done(back, `Saved “${fields.title}”.`);
}

export async function deleteTemplateTask(fd: FormData) {
  await requireManager();
  const back = `/templates/${str(fd, "template_id")}`;
  const supabase = await createClient();
  const { error } = await supabase.from("template_tasks").delete().eq("id", str(fd, "id"));
  if (error) fail(back, error.message);
  done(back, "Task removed from the template.");
}

// ---------- comments ----------
export async function addComment(fd: FormData) {
  const me = await requireProfile();
  const taskId = str(fd, "task_id");
  const path = `/tasks/${taskId}`;
  const body = str(fd, "body");
  if (!body) fail(path, "Write a comment first.");
  const [people, teams] = await Promise.all([getPeople(), getTeams()]);
  const mentionedTeams = teams.filter((t) => t.active && body.includes(`@${t.name}`));
  const mentions = [...new Set(fd.getAll("mention").map(String))].filter((id) => {
    const p = people.find((x) => x.id === id);
    const named = p && body.includes(`@${p.full_name}`);
    const viaTeam = mentionedTeams.some((t) => t.member_ids.includes(id));
    return p && p.active && p.id !== me.id && (named || viaTeam);
  });
  const supabase = await createClient();
  const { error } = await supabase.from("comments").insert({ task_id: taskId, body, author_id: me.id, mentions });
  if (error) fail(path, error.message);
  done(path);
}

export async function deleteComment(fd: FormData) {
  await requireAdmin();
  const taskId = str(fd, "task_id");
  const supabase = await createClient();
  const { error } = await supabase.from("comments").delete().eq("id", str(fd, "id"));
  if (error) fail(`/tasks/${taskId}`, error.message);
  done(`/tasks/${taskId}`);
}

// ---------- time ----------
export async function logTime(fd: FormData) {
  const me = await requireProfile();
  const back = safePath(str(fd, "redirect_to"), "/time");
  const hours = Number.parseFloat(str(fd, "hours"));
  if (!Number.isFinite(hours) || hours <= 0 || hours > 24) fail(back, "Hours must be between 0 and 24.");
  const work = str(fd, "work");
  const taskId = opt(fd, "task_id");
  const projectId = opt(fd, "project_id") ?? (work.startsWith("p:") ? work.slice(2) : null);
  const categoryId = work.startsWith("c:") ? work.slice(2) : null;
  if (!taskId && !projectId && !categoryId) fail(back, "Pick a project or a General Time item.");
  const supabase = await createClient();

  let resolvedProject = projectId;
  if (taskId) {
    const { data: t } = await supabase.from("tasks").select("project_id").eq("id", taskId).single();
    resolvedProject = t?.project_id ?? projectId;
  }
  const { error } = await supabase.from("time_entries").insert({
    task_id: categoryId ? null : taskId,
    project_id: categoryId ? null : resolvedProject,
    category_id: categoryId,
    user_id: me.id,
    work_date: optDate(fd, "work_date") ?? undefined,
    hours,
    note: opt(fd, "note"),
  });
  if (error) fail(back, error.message);
  done(back, `Logged ${hours} h.`);
}

type GridEntry = { id: string; task_id: string | null; project_id: string | null; category_id: string | null; work_date: string; hours: number; note: string | null; job_role_id: string | null };

export async function saveTimesheetWeek(fd: FormData) {
  const me = await requireProfile();
  const userId = str(fd, "user_id") || me.id;
  const week = optDate(fd, "week");
  const back = safePath(str(fd, "redirect_to"), "/time");
  if (!week) fail(back, "Pick a week.");
  if (userId !== me.id && me.role !== "admin") fail(back, "You can only fill in your own timesheet.");
  const end = addDays(week, 6);
  const supabase = await createClient();

  const { data: sheet } = await supabase.from("timesheets").select("status").eq("user_id", userId).eq("week_start", week).maybeSingle();
  if (sheet && (sheet.status === "submitted" || sheet.status === "approved")) {
    fail(back, "This week is submitted or approved, so it's locked. Recall it, or ask an admin to reopen it.");
  }

  const { data: rows, error: loadError } = await supabase
    .from("time_entries")
    .select("id, task_id, project_id, category_id, work_date, hours, note, job_role_id")
    .eq("user_id", userId)
    .gte("work_date", week)
    .lte("work_date", end);
  if (loadError) fail(back, loadError.message);
  const existing = (rows ?? []) as GridEntry[];
  const keyOf = (e: GridEntry) => (e.category_id ? `c:${e.category_id}` : e.task_id ? `t:${e.task_id}` : `p:${e.project_id}`);

  const target = (key: string) =>
    key.startsWith("c:")
      ? { category_id: key.slice(2), task_id: null, project_id: null }
      : key.startsWith("t:")
        ? { task_id: key.slice(2), category_id: null }
        : { project_id: key.slice(2), task_id: null, category_id: null };

  const inserts: Record<string, unknown>[] = [];
  const updates: { id: string; patch: Record<string, unknown> }[] = [];
  const deletes: string[] = [];
  let changed = 0;

  for (const [field, raw] of fd.entries()) {
    if (typeof raw !== "string" || !field.startsWith("h|")) continue;
    const [, key, day] = field.split("|");
    if (!key || !day || !isValidISODate(day) || day < week || day > end) continue;
    if (!/^[tpc]:[0-9a-f-]{36}$/.test(key)) continue;
    const hours = raw.trim() === "" ? 0 : Math.round(Number.parseFloat(raw) * 100) / 100;
    if (!Number.isFinite(hours) || hours < 0 || hours > 24) fail(back, "Each day's hours must be between 0 and 24.");
    const noteField = fd.get(`n|${key}|${day}`);
    const note = typeof noteField === "string" ? noteField.trim() || null : undefined;
    const roleField = fd.get(`r|${key}`);
    const role = typeof roleField === "string" ? roleField || null : undefined;
    const cell = existing.filter((e) => keyOf(e) === key && e.work_date === day);
    const sum = cell.reduce((t, e) => t + Number(e.hours), 0);
    const sameNote = note === undefined || (cell.length === 1 ? (cell[0].note ?? null) === note : cell.length === 0 && note === null);
    const sameRole = role === undefined || key.startsWith("c:") || cell.every((e) => e.job_role_id === role);
    if (Math.abs(sum - hours) < 0.001 && sameNote && sameRole) continue;
    changed++;
    const roleValue = key.startsWith("c:") ? {} : role !== undefined ? { job_role_id: role } : {};
    if (hours === 0) {
      deletes.push(...cell.map((e) => e.id));
    } else if (cell.length === 1) {
      updates.push({ id: cell[0].id, patch: { hours, ...(note !== undefined ? { note } : {}), ...roleValue } });
    } else {
      deletes.push(...cell.map((e) => e.id));
      const merged = note !== undefined ? note : cell.map((e) => e.note).filter(Boolean).join("; ") || null;
      inserts.push({ user_id: userId, work_date: day, hours, note: merged, ...target(key), ...roleValue });
    }
  }

  if (!changed) done(back, "Nothing to save.");
  if (deletes.length) {
    const { error } = await supabase.from("time_entries").delete().in("id", deletes);
    if (error) fail(back, error.message);
  }
  for (const u of updates) {
    const { error } = await supabase.from("time_entries").update(u.patch).eq("id", u.id);
    if (error) fail(back, error.message);
  }
  if (inserts.length) {
    const { error } = await supabase.from("time_entries").insert(inserts);
    if (error) fail(back, error.message);
  }
  done(back, `Saved the week (${changed} ${changed === 1 ? "change" : "changes"}).`);
}

export async function startTimer(fd: FormData) {
  await requireProfile();
  const back = safePath(str(fd, "redirect_to"), "/");
  const taskId = str(fd, "task_id");
  if (!taskId) fail(back, "Pick a task.");
  const supabase = await createClient();
  const { data: running } = await supabase.from("running_timers").select("task_id, task:tasks(title)").maybeSingle();
  if (running) {
    if (running.task_id === taskId) done(back, "Your timer is already running on this task.");
    const title = (running.task as unknown as { title: string } | null)?.title ?? "another task";
    fail(back, `Your timer is running on "${title}". Stop it first, then log or discard that time.`);
  }
  const { data: task } = await supabase.from("tasks").select("project:projects(status)").eq("id", taskId).maybeSingle();
  const pst = (task?.project as unknown as { status: string } | null)?.status;
  if (pst && !["active", "on_hold"].includes(pst)) {
    fail(back, pst === "planning" ? "That project is in Planning, so time can't be logged yet." : "That project is closed, so time can't be logged on it.");
  }
  const { error } = await supabase.from("running_timers").insert({ task_id: taskId });
  if (error) fail(back, error.message);
  done(back, "Timer started.");
}

export async function logTimer(fd: FormData) {
  const me = await requireProfile();
  const back = "/timer";
  const hours = Number.parseFloat(str(fd, "hours"));
  if (!Number.isFinite(hours) || hours <= 0 || hours > 24) fail(back, "Hours must be between 0 and 24.");
  const supabase = await createClient();
  const { data: timer } = await supabase.from("running_timers").select("task_id").maybeSingle();
  if (!timer) fail("/", "Your timer isn't running any more.");
  const { error } = await supabase.from("time_entries").insert({
    task_id: timer.task_id,
    user_id: me.id,
    work_date: optDate(fd, "work_date") ?? undefined,
    hours,
    note: opt(fd, "note"),
  });
  if (error) fail(back, error.message);
  await supabase.from("running_timers").delete().eq("user_id", me.id);
  done(`/tasks/${timer.task_id}`, `Logged ${hours} h. Timer stopped.`);
}

export async function discardTimer() {
  const me = await requireProfile();
  const supabase = await createClient();
  const { data: timer } = await supabase.from("running_timers").select("task_id").maybeSingle();
  const { error } = await supabase.from("running_timers").delete().eq("user_id", me.id);
  if (error) fail("/timer", error.message);
  done(timer ? `/tasks/${timer.task_id}` : "/", "Timer discarded. Nothing was logged.");
}

/** Edit a time entry: your own, or anyone's if you're an admin (enforced by RLS). */
export async function updateTime(fd: FormData) {
  await requireProfile();
  const back = safePath(str(fd, "redirect_to"), "/time");
  const hours = Number.parseFloat(str(fd, "hours"));
  if (!Number.isFinite(hours) || hours <= 0 || hours > 24) fail(back, "Hours must be between 0 and 24.");
  const workDate = optDate(fd, "work_date");
  if (!workDate) fail(back, "Pick a date.");
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("time_entries")
    .update({
      work_date: workDate,
      hours,
      note: opt(fd, "note"),
    })
    .eq("id", str(fd, "id"))
    .select("id");
  if (error) fail(back, error.message);
  if (!data?.length) fail(back, "You can only edit your own time entries.");
  done(back, "Time entry updated.");
}

/** Remove a time entry: your own, or anyone's if you're an admin (enforced by RLS). */
export async function deleteTime(fd: FormData) {
  await requireProfile();
  const back = safePath(str(fd, "redirect_to"), "/time");
  const supabase = await createClient();
  const { data, error } = await supabase.from("time_entries").delete().eq("id", str(fd, "id")).select("id");
  if (error) fail(back, error.message);
  if (!data?.length) fail(back, "You can only remove your own time entries.");
  done(back, "Time entry removed.");
}

// ---------- timesheets ----------
export async function submitTimesheet(fd: FormData) {
  await requireProfile();
  const back = safePath(str(fd, "redirect_to"), "/time");
  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_timesheet", { p_week: str(fd, "week") });
  if (error) fail(back, error.message);
  done(back, "Week submitted. Its time is locked until an admin approves or returns it.");
}

export async function recallTimesheet(fd: FormData) {
  await requireProfile();
  const back = safePath(str(fd, "redirect_to"), "/time");
  const supabase = await createClient();
  const { error } = await supabase.rpc("recall_timesheet", { p_week: str(fd, "week") });
  if (error) fail(back, error.message);
  done(back, "Week recalled. You can change its time and submit again.");
}

export async function decideTimesheet(fd: FormData) {
  await requireProfile();
  const back = safePath(str(fd, "redirect_to"), "/time/approvals");
  const approve = str(fd, "decision") === "approve";
  const supabase = await createClient();
  const { error } = await supabase.rpc("decide_timesheet", {
    p_id: str(fd, "id"),
    p_approve: approve,
    p_note: opt(fd, "note"),
  });
  if (error) fail(back, error.message);
  done(back, approve ? "Timesheet approved." : "Timesheet returned with your note.");
}

export async function reopenTimesheet(fd: FormData) {
  await requireProfile();
  const back = safePath(str(fd, "redirect_to"), "/time/approvals");
  const supabase = await createClient();
  const { error } = await supabase.rpc("reopen_timesheet", { p_id: str(fd, "id") });
  if (error) fail(back, error.message);
  done(back, "Timesheet reopened. Its time can be changed again.");
}

// ---------- inbox ----------
export async function markAllRead() {
  const me = await requireProfile();
  const supabase = await createClient();
  await supabase
    .from("notification_events")
    .update({ read_at: new Date().toISOString() })
    .eq("recipient_id", me.id)
    .is("read_at", null);
  done("/inbox");
}

// ---------- people (admin) ----------
export async function updateMember(fd: FormData) {
  const me = await requireAdmin();
  const id = str(fd, "id");
  const role = ROLES.find((r) => r.value === str(fd, "role"))?.value ?? "member";
  const active = str(fd, "active") === "on";
  if (id === me.id && (role !== "admin" || !active)) {
    fail("/admin", "You can't remove your own admin access. Ask another admin.");
  }
  const weeklyHours = Number.parseFloat(str(fd, "weekly_hours"));
  if (!Number.isFinite(weeklyHours) || weeklyHours < 0 || weeklyHours > 80) {
    fail("/admin", "Weekly hours must be between 0 and 80.");
  }
  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({ full_name: str(fd, "full_name") || undefined, role, active, weekly_hours: weeklyHours })
    .eq("id", id);
  if (error) fail("/admin", error.message);
  const roleIds = [...new Set(fd.getAll("role_ids").map(String).filter(Boolean))];
  const mainRole = roleIds.includes(str(fd, "main_role_id")) ? str(fd, "main_role_id") : roleIds[0];
  const { error: clearError } = await supabase.from("profile_job_roles").delete().eq("profile_id", id);
  if (clearError) fail("/admin", clearError.message);
  if (roleIds.length) {
    const { error: rolesError } = await supabase
      .from("profile_job_roles")
      .insert(roleIds.map((role_id) => ({ profile_id: id, role_id, is_main: role_id === mainRole })));
    if (rolesError) fail("/admin", rolesError.message);
  }
  done("/admin", "Saved.");
}
