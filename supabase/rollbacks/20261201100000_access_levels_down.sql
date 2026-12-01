-- Undo 20261201100000_access_levels. The enum values pm and cp stay (Postgres can't drop them); people on them go back to member.

update public.profiles set role = 'member' where role::text in ('pm', 'cp');

alter policy "admin add companies" on public.companies with check (public.is_admin());
alter policy "admin edit companies" on public.companies using (public.is_admin()) with check (public.is_admin());
alter policy "admin add projects" on public.projects with check (public.is_admin());
alter policy "admin edit projects" on public.projects using (public.is_admin()) with check (public.is_admin());
alter policy "admin manage templates" on public.project_templates using (public.is_admin()) with check (public.is_admin());
alter policy "admin manage template tasks" on public.template_tasks using (public.is_admin()) with check (public.is_admin());
alter policy "admin manage template task assignees" on public.template_task_assignees using (public.is_admin()) with check (public.is_admin());
alter policy "admin manage template role slots" on public.template_task_role_slots using (public.is_admin()) with check (public.is_admin());
alter policy "admin add tasks" on public.tasks with check (public.is_admin());
alter policy "admin or assignee edit tasks" on public.tasks using (public.is_admin() or public.is_task_assignee(id)) with check (public.is_admin() or public.is_task_assignee(id));
alter policy "admin delete tasks" on public.tasks using (public.is_admin());
alter policy "admin add task assignees" on public.task_assignees with check (public.is_admin());
alter policy "admin update task assignees" on public.task_assignees using (public.is_admin()) with check (public.is_admin());
alter policy "admin remove task assignees" on public.task_assignees using (public.is_admin());
alter policy "admin add role slots" on public.task_role_slots with check (public.is_admin());
alter policy "admin remove role slots" on public.task_role_slots using (public.is_admin());
alter policy "proofs delete" on public.proofs using (public.is_admin());
alter policy "proof versions delete" on public.proof_versions using (public.is_admin());
alter policy "proof comments delete" on public.proof_comments using (author_id = (select auth.uid()) or public.is_admin());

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

select pg_temp.swap('public.can_decide_proof(uuid)', 'public.can_manage_work()', 'public.is_admin()');
select pg_temp.swap('public.can_manage_proof(uuid)', 'public.can_manage_work()', 'public.is_admin()');
select pg_temp.swap('public.can_upload_proof(uuid)', 'public.can_manage_work()', 'public.is_admin()');
select pg_temp.swap('public.guard_proof_rename()', 'public.can_manage_work()', 'public.is_admin()');
select pg_temp.swap('public.recompute_proof_status(uuid)', 'p.role::text in (''admin'', ''pm'')', 'p.role = ''admin''', 2);
select pg_temp.swap('public.notify_proof_decision()', 'p.role::text in (''admin'', ''pm'')', 'p.role = ''admin''');
select pg_temp.swap('public.create_project_from_template(uuid, text, uuid, uuid, date, date)', 'not public.can_manage_work()', 'not public.is_admin()');
select pg_temp.swap('public.create_project_from_template(uuid, text, uuid, uuid, date, date)', 'Only Admins and PMs can create projects.', 'Only an admin can create projects.');
select pg_temp.swap('public.create_template_from_project(uuid, text)', 'not public.can_manage_work()', 'not public.is_admin()');
select pg_temp.swap('public.create_template_from_project(uuid, text)', 'Only Admins and PMs can create templates.', 'Only an admin can create templates.');
select pg_temp.swap('public.assign_role_slot(uuid, uuid)', 'not public.can_edit_tasks()', 'not public.is_admin()');
select pg_temp.swap('public.assign_role_slot(uuid, uuid)', 'Only Admins, PMs and CPs can assign work.', 'Only an admin can assign work.');
select pg_temp.swap('public.guard_task_update()', 'not public.can_edit_tasks()', 'not public.is_admin()');
select pg_temp.swap('public.guard_task_update()', 'Only Admins, PMs and CPs can change task details.', 'Only an admin can change task details.');

drop function public.can_edit_tasks();
drop function public.can_manage_work();

delete from supabase_migrations.schema_migrations where version = '20261201100000';
