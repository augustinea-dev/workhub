-- Undo 20261201120000_project_work_types.

create function pg_temp.swap_all(fn regprocedure, pairs text[])
returns void
language plpgsql
as $$
declare
  d text := pg_get_functiondef(fn);
  i int;
  n int;
begin
  for i in 1 .. array_length(pairs, 1) / 2 loop
    n := (length(d) - length(replace(d, pairs[2 * i - 1], ''))) / length(pairs[2 * i - 1]);
    if n <> 1 then
      raise exception '% has % copies of [%], expected 1', fn, n, pairs[2 * i - 1];
    end if;
    d := replace(d, pairs[2 * i - 1], pairs[2 * i]);
  end loop;
  execute d;
end;
$$;

select pg_temp.swap_all('public.create_project_from_template(uuid, text, uuid, uuid, date, date, uuid)', array[
  'p_due date, p_work_type uuid DEFAULT NULL::uuid)', 'p_due date)',
  'insert into public.projects (name, company_id, owner_id, status, start_date, due_date, description, work_type_id)',
  'insert into public.projects (name, company_id, owner_id, status, start_date, due_date, description)',
  'coalesce(p_due, public.add_working_days(p_start, last_day)), t.description, coalesce(p_work_type, t.work_type_id)',
  'coalesce(p_due, public.add_working_days(p_start, last_day)), t.description'
]);
drop function public.create_project_from_template(uuid, text, uuid, uuid, date, date, uuid);

select pg_temp.swap_all('public.create_template_from_project(uuid, text)', array[
  'insert into public.project_templates (name, description, work_type_id)', 'insert into public.project_templates (name, description)',
  'select p_name, p.description, p.work_type_id from public.projects p', 'select p_name, p.description from public.projects p'
]);

drop trigger projects_check_work_type on public.projects;
drop function public.check_project_work_type();
alter table public.project_templates drop column work_type_id;
alter table public.projects drop column work_type_id;
drop table public.work_types;

delete from supabase_migrations.schema_migrations where version = '20261201120000';
