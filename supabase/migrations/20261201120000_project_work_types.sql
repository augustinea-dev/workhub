-- Project types for reporting (Blog, Event, Landing Page...), required on new projects. Managed by Admins.
-- Separate from projects.project_type, the code at the end of project names (shown as Name suffix).

create table public.work_types (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique check (length(trim(name)) > 0),
  active      boolean not null default true,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now()
);

insert into public.work_types (name, sort_order) values
  ('Account Management Retainer', 10),
  ('Annual Planning', 20),
  ('Annual Report', 30),
  ('Augustine General (Augustine Agency Specific Initiatives, Not Related to Other Project Types)', 40),
  ('Blog', 50),
  ('Board Meeting Deck', 60),
  ('Branding/Rebranding', 70),
  ('Campaign Development', 80),
  ('Digital - e-Comm', 90),
  ('Digital - Programmatic Display', 100),
  ('Digital - Reporting', 110),
  ('eBlast/eNewsletter', 120),
  ('Event', 130),
  ('Experiential', 140),
  ('Hard Costs', 150),
  ('Landing Page', 160),
  ('New Business General', 170),
  ('New Business - Pitch', 180),
  ('New Business - RFP Response', 190),
  ('New Business Proposal', 200),
  ('Out of Home (Billboards, Airport Displays, Etc)', 210),
  ('Paid Media Strategy', 220),
  ('Photo/Video Shoot', 230),
  ('Podcast', 240),
  ('Point of Sale Development', 250),
  ('Print (Posters, Collateral, Signs, Other Not POS)', 260),
  ('Public Relations - Pitches & Reporting', 270),
  ('Social Media', 280),
  ('Standee', 290),
  ('Strategy Deck', 300),
  ('Template Development for Client', 310),
  ('Video/Animations', 320),
  ('Visitor''s Guide', 330),
  ('Web Page/Website Updates', 340),
  ('Website Development (New)/Website Refresh', 350),
  ('Website Support Retainer', 360);

alter table public.work_types enable row level security;
create policy "staff read work types" on public.work_types for select to authenticated using (public.is_active_user());
create policy "admin manage work types" on public.work_types for all to authenticated using (public.is_admin()) with check (public.is_admin());

alter table public.projects add column work_type_id uuid references public.work_types (id) on delete restrict;
alter table public.project_templates add column work_type_id uuid references public.work_types (id) on delete set null;
create index projects_work_type_idx on public.projects (work_type_id);

create function public.check_project_work_type()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if new.work_type_id is null and (tg_op = 'INSERT' or old.work_type_id is not null) then
    raise exception 'Pick a project type.';
  end if;
  if new.work_type_id is not null and (tg_op = 'INSERT' or new.work_type_id is distinct from old.work_type_id)
     and not exists (select 1 from public.work_types where id = new.work_type_id and active) then
    raise exception 'That project type is retired. Pick another one.';
  end if;
  return new;
end;
$$;

create trigger projects_check_work_type
  before insert or update of work_type_id on public.projects
  for each row execute function public.check_project_work_type();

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

select pg_temp.swap_all('public.create_project_from_template(uuid, text, uuid, uuid, date, date)', array[
  'p_due date)', 'p_due date, p_work_type uuid DEFAULT NULL)',
  'insert into public.projects (name, company_id, owner_id, status, start_date, due_date, description)',
  'insert into public.projects (name, company_id, owner_id, status, start_date, due_date, description, work_type_id)',
  'coalesce(p_due, public.add_working_days(p_start, last_day)), t.description',
  'coalesce(p_due, public.add_working_days(p_start, last_day)), t.description, coalesce(p_work_type, t.work_type_id)'
]);
drop function public.create_project_from_template(uuid, text, uuid, uuid, date, date);

select pg_temp.swap_all('public.create_template_from_project(uuid, text)', array[
  'insert into public.project_templates (name, description)', 'insert into public.project_templates (name, description, work_type_id)',
  'select p_name, p.description from public.projects p', 'select p_name, p.description, p.work_type_id from public.projects p'
]);
