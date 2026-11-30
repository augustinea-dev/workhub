-- Proofing test: named reviewers per proof (Reviewer, or Reviewer & Approver), one decision per approver
-- per version, an all-or-any decision rule, commenting limited to the project, and area boxes on comments.

alter table public.proofs
  add column decision_rule text not null default 'all' check (decision_rule in ('all', 'any'));

alter table public.proof_comments
  add column w numeric(6, 5) check (w > 0 and w <= 1),
  add column h numeric(6, 5) check (h > 0 and h <= 1),
  add constraint proof_comments_box check ((w is null) = (h is null));

create table public.proof_reviewers (
  id          uuid primary key default gen_random_uuid(),
  proof_id    uuid not null references public.proofs (id) on delete cascade,
  profile_id  uuid not null references public.profiles (id) on delete cascade,
  approver    boolean not null default true,
  added_by    uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  unique (proof_id, profile_id)
);

create table public.proof_decisions (
  id          uuid primary key default gen_random_uuid(),
  proof_id    uuid not null references public.proofs (id) on delete cascade,
  version_id  uuid not null references public.proof_versions (id) on delete cascade,
  profile_id  uuid not null references public.profiles (id) on delete cascade,
  decision    public.proof_status not null check (decision in ('approved', 'changes_requested')),
  decided_at  timestamptz not null default now(),
  unique (version_id, profile_id)
);

create function public.can_manage_proof(p_proof uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin() or exists (
    select 1 from public.proofs pf
      join public.tasks t on t.id = pf.task_id
      join public.projects p on p.id = t.project_id
     where pf.id = p_proof
       and (p.owner_id = (select auth.uid())
            or pf.created_by = (select auth.uid())
            or exists (select 1 from public.task_assignees a where a.task_id = t.id and a.profile_id = (select auth.uid())))
  );
$$;

create function public.can_comment_proof(p_proof uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.can_manage_proof(p_proof)
      or exists (select 1 from public.proof_reviewers r where r.proof_id = p_proof and r.profile_id = (select auth.uid()))
      or exists (
        select 1 from public.proofs pf
          join public.tasks t on t.id = pf.task_id
          join public.tasks pt on pt.project_id = t.project_id
          join public.task_assignees a on a.task_id = pt.id
         where pf.id = p_proof and a.profile_id = (select auth.uid())
      );
$$;

alter table public.proof_reviewers enable row level security;
alter table public.proof_decisions enable row level security;

create policy "proof reviewers read" on public.proof_reviewers for select to authenticated using (public.is_active_user());
create policy "proof reviewers add" on public.proof_reviewers for insert to authenticated
  with check (public.can_manage_proof(proof_id));
create policy "proof reviewers change" on public.proof_reviewers for update to authenticated
  using (public.can_manage_proof(proof_id)) with check (public.can_manage_proof(proof_id));
create policy "proof reviewers remove" on public.proof_reviewers for delete to authenticated
  using (public.can_manage_proof(proof_id));

create policy "proof decisions read" on public.proof_decisions for select to authenticated using (public.is_active_user());

drop policy "proof comments add" on public.proof_comments;
create policy "proof comments add" on public.proof_comments for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and public.can_comment_proof((select v.proof_id from public.proof_versions v where v.id = version_id))
  );

create or replace function public.guard_proof_rename()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null and not public.is_admin()
     and coalesce(current_setting('workhub.proof_status_change', true), '') <> 'on'
     and (to_jsonb(new) - array['title', 'decision_rule', 'updated_at'])
         is distinct from (to_jsonb(old) - array['title', 'decision_rule', 'updated_at']) then
    raise exception 'Use the decision buttons to change a proof''s status.';
  end if;
  return new;
end;
$$;

create function public.recompute_proof_status(p_proof uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  latest uuid;
  rule text;
  req record;
  approvers integer;
  approved integer;
  last_ok record;
begin
  select v.id into latest from public.proof_versions v where v.proof_id = p_proof order by v.number desc limit 1;
  select decision_rule into rule from public.proofs where id = p_proof;
  select d.profile_id, d.decided_at into req
    from public.proof_decisions d where d.version_id = latest and d.decision = 'changes_requested'
   order by d.decided_at desc limit 1;
  select count(*) into approvers from public.proof_reviewers where proof_id = p_proof and approver;
  select count(*) into approved
    from public.proof_decisions d join public.proof_reviewers r on r.proof_id = p_proof and r.profile_id = d.profile_id and r.approver
   where d.version_id = latest and d.decision = 'approved';
  select d.profile_id, d.decided_at into last_ok
    from public.proof_decisions d where d.version_id = latest and d.decision = 'approved'
   order by d.decided_at desc limit 1;
  perform set_config('workhub.proof_status_change', 'on', true);
  if req.profile_id is not null then
    update public.proofs set status = 'changes_requested', decided_by = req.profile_id, decided_at = req.decided_at, updated_at = now()
     where id = p_proof;
  elsif approvers > 0 and ((rule = 'all' and approved >= approvers) or (rule = 'any' and approved >= 1)) then
    update public.proofs set status = 'approved', decided_by = last_ok.profile_id, decided_at = last_ok.decided_at, updated_at = now()
     where id = p_proof;
  else
    update public.proofs set status = 'in_review', decided_by = null, decided_at = null, updated_at = now()
     where id = p_proof and status <> 'in_review';
  end if;
  perform set_config('workhub.proof_status_change', '', true);
end;
$$;

create or replace function public.decide_proof(p_proof uuid, p_status public.proof_status)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  st public.project_status;
  latest uuid;
  overrides boolean := public.can_decide_proof(p_proof);
  approver boolean := exists (
    select 1 from public.proof_reviewers where proof_id = p_proof and profile_id = auth.uid() and approver
  );
begin
  if not (overrides or approver) then
    raise exception 'Only the proof''s approvers, the project owner or an Admin can decide on it.';
  end if;
  if p_status = 'in_review' and not overrides then
    raise exception 'Only the project owner or an Admin can set a proof back to In review.';
  end if;
  select p.status into st
    from public.proofs pf join public.tasks t on t.id = pf.task_id join public.projects p on p.id = t.project_id
   where pf.id = p_proof;
  if st in ('complete', 'cancelled') then
    raise exception 'This project is %, so its proofs can''t change. Set it back to Active first.', initcap(st::text);
  end if;
  select v.id into latest from public.proof_versions v where v.proof_id = p_proof order by v.number desc limit 1;
  if p_status = 'in_review' then
    delete from public.proof_decisions where version_id = latest;
  else
    insert into public.proof_decisions (proof_id, version_id, profile_id, decision)
    values (p_proof, latest, auth.uid(), p_status)
    on conflict (version_id, profile_id) do update set decision = excluded.decision, decided_at = now();
  end if;
  if overrides and not approver then
    perform set_config('workhub.proof_status_change', 'on', true);
    update public.proofs
       set status = p_status,
           decided_by = case when p_status = 'in_review' then null else auth.uid() end,
           decided_at = case when p_status = 'in_review' then null else now() end,
           updated_at = now()
     where id = p_proof;
    perform set_config('workhub.proof_status_change', '', true);
  else
    perform public.recompute_proof_status(p_proof);
  end if;
end;
$$;

create function public.recompute_proof_after_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.recompute_proof_status(coalesce(new.proof_id, old.proof_id));
  return null;
end;
$$;

create trigger proof_reviewers_recompute
  after insert or update or delete on public.proof_reviewers
  for each row execute function public.recompute_proof_after_change();

create function public.recompute_proof_on_rule()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.decision_rule is distinct from old.decision_rule then
    perform public.recompute_proof_status(new.id);
  end if;
  return null;
end;
$$;

create trigger proofs_recompute_rule
  after update of decision_rule on public.proofs
  for each row execute function public.recompute_proof_on_rule();

create or replace function public.notify_proof(p_proof uuid, p_kind text, p_summary text, p_extra uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notification_events (recipient_id, actor_id, kind, task_id, project_id, proof_id, summary)
  select distinct r.id, auth.uid(), p_kind, t.id, t.project_id, pf.id, p_summary
    from public.proofs pf
    join public.tasks t on t.id = pf.task_id
    join public.projects pr on pr.id = t.project_id
    cross join lateral (
      select a.profile_id as id from public.task_assignees a where a.task_id = t.id
      union select rv.profile_id from public.proof_reviewers rv where rv.proof_id = pf.id
      union select pr.owner_id
      union select pf.created_by
      union select p_extra
    ) r
    join public.profiles p on p.id = r.id and p.active
   where pf.id = p_proof
     and r.id is distinct from auth.uid();
end;
$$;

create function public.notify_proof_reviewer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.profile_id is distinct from auth.uid() then
    insert into public.notification_events (recipient_id, actor_id, kind, task_id, project_id, proof_id, summary)
    select new.profile_id, auth.uid(), 'proof_request', t.id, t.project_id, pf.id,
           case when new.approver then 'Please review and approve: ' else 'Please review: ' end || pf.title
      from public.proofs pf join public.tasks t on t.id = pf.task_id
     where pf.id = new.proof_id;
  end if;
  return null;
end;
$$;

create trigger proof_reviewers_notify
  after insert on public.proof_reviewers
  for each row execute function public.notify_proof_reviewer();
