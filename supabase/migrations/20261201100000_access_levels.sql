-- PM/Finance and CP access levels.
-- PM/Finance: clients (add, edit, deactivate), projects (add, edit), templates, tasks, Reports, Workload, proofs like an Admin.
-- CP: tasks on any project (add, edit, reassign, delete) and Workload.
-- Deleting projects and clients, people, roles, teams, holidays, General Time, settings and timesheet approvals stay Admin only.

alter type public.user_role add value if not exists 'pm';
alter type public.user_role add value if not exists 'cp';

create function public.can_manage_work()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
     where id = (select auth.uid()) and active and role::text in ('admin', 'pm')
  );
$$;

create function public.can_edit_tasks()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
     where id = (select auth.uid()) and active and role::text in ('admin', 'pm', 'cp')
  );
$$;

alter policy "admin add companies" on public.companies with check (public.can_manage_work());
alter policy "admin edit companies" on public.companies using (public.can_manage_work()) with check (public.can_manage_work());

alter policy "admin add projects" on public.projects with check (public.can_manage_work());
alter policy "admin edit projects" on public.projects using (public.can_manage_work()) with check (public.can_manage_work());

alter policy "admin manage templates" on public.project_templates using (public.can_manage_work()) with check (public.can_manage_work());
alter policy "admin manage template tasks" on public.template_tasks using (public.can_manage_work()) with check (public.can_manage_work());
alter policy "admin manage template task assignees" on public.template_task_assignees using (public.can_manage_work()) with check (public.can_manage_work());
alter policy "admin manage template role slots" on public.template_task_role_slots using (public.can_manage_work()) with check (public.can_manage_work());

alter policy "admin add tasks" on public.tasks with check (public.can_edit_tasks());
alter policy "admin or assignee edit tasks" on public.tasks
  using (public.can_edit_tasks() or public.is_task_assignee(id)) with check (public.can_edit_tasks() or public.is_task_assignee(id));
alter policy "admin delete tasks" on public.tasks using (public.can_edit_tasks());

alter policy "admin add task assignees" on public.task_assignees with check (public.can_edit_tasks());
alter policy "admin update task assignees" on public.task_assignees using (public.can_edit_tasks()) with check (public.can_edit_tasks());
alter policy "admin remove task assignees" on public.task_assignees using (public.can_edit_tasks());
alter policy "admin add role slots" on public.task_role_slots with check (public.can_edit_tasks());
alter policy "admin remove role slots" on public.task_role_slots using (public.can_edit_tasks());

alter policy "proofs delete" on public.proofs using (public.can_manage_work());
alter policy "proof versions delete" on public.proof_versions using (public.can_manage_work());
alter policy "proof comments delete" on public.proof_comments using (author_id = (select auth.uid()) or public.can_manage_work());

create function pg_temp.swap(fn regprocedure, old text, new text, times int default 1)
returns void
language plpgsql
as $$
declare
  d text := pg_get_functiondef(fn);
  n int := (length(d) - length(replace(d, old, ''))) / length(old);
begin
  if n <> times then
    raise exception '% has % copies of [%], expected %', fn, n, old, times;
  end if;
  execute replace(d, old, new);
end;
$$;

select pg_temp.swap('public.can_decide_proof(uuid)', 'public.is_admin()', 'public.can_manage_work()');
select pg_temp.swap('public.can_manage_proof(uuid)', 'public.is_admin()', 'public.can_manage_work()');
select pg_temp.swap('public.can_upload_proof(uuid)', 'public.is_admin()', 'public.can_manage_work()');
select pg_temp.swap('public.guard_proof_rename()', 'public.is_admin()', 'public.can_manage_work()');
select pg_temp.swap('public.recompute_proof_status(uuid)', 'p.role = ''admin''', 'p.role::text in (''admin'', ''pm'')', 2);
select pg_temp.swap('public.notify_proof_decision()', 'p.role = ''admin''', 'p.role::text in (''admin'', ''pm'')');
select pg_temp.swap('public.create_project_from_template(uuid, text, uuid, uuid, date, date)', 'not public.is_admin()', 'not public.can_manage_work()');
select pg_temp.swap('public.create_project_from_template(uuid, text, uuid, uuid, date, date)', 'Only an admin can create projects.', 'Only Admins and PMs can create projects.');
select pg_temp.swap('public.create_template_from_project(uuid, text)', 'not public.is_admin()', 'not public.can_manage_work()');
select pg_temp.swap('public.create_template_from_project(uuid, text)', 'Only an admin can create templates.', 'Only Admins and PMs can create templates.');
select pg_temp.swap('public.assign_role_slot(uuid, uuid)', 'not public.is_admin()', 'not public.can_edit_tasks()');
select pg_temp.swap('public.assign_role_slot(uuid, uuid)', 'Only an admin can assign work.', 'Only Admins, PMs and CPs can assign work.');
select pg_temp.swap('public.guard_task_update()', 'not public.is_admin()', 'not public.can_edit_tasks()');
select pg_temp.swap('public.guard_task_update()', 'Only an admin can change task details.', 'Only Admins, PMs and CPs can change task details.');
