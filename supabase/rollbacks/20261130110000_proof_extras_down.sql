-- Undoes 20261130110000_proof_extras (highlights, proof @mentions, final sign-off). The enum value
-- ready_for_signoff stays (Postgres can't drop it); proofs in that state go back to In review. Run as one script.
begin;

update public.proofs set status = 'in_review', decided_by = null, decided_at = null where status = 'ready_for_signoff';
drop trigger if exists proof_comments_clean_mentions on public.proof_comments;
drop function if exists public.clean_proof_mentions();
alter table public.proof_comments drop column if exists style, drop column if exists mentions;

drop trigger if exists proofs_recompute_rule on public.proofs;
alter table public.proofs drop column if exists needs_signoff;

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

create or replace function public.recompute_proof_status(p_proof uuid)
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

create or replace function public.recompute_proof_on_rule()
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

drop function if exists public.notify_proof(uuid, text, text, uuid, uuid[]);
create function public.notify_proof(p_proof uuid, p_kind text, p_summary text, p_extra uuid)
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

create or replace function public.notify_proof_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  pid uuid;
  who text;
begin
  select v.proof_id into pid from public.proof_versions v where v.id = new.version_id;
  select coalesce(nullif(full_name, ''), email) into who from public.profiles where id = new.author_id;
  perform public.notify_proof(pid, 'proof_comment',
    who || case when new.parent_id is null then ' commented on ' else ' replied on ' end
        || (select title from public.proofs where id = pid) || ': ' || left(new.body, 80),
    case when new.parent_id is null then null else (select author_id from public.proof_comments where id = new.parent_id) end);
  return null;
end;
$$;

create or replace function public.notify_proof_decision()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.decided_at is not null and new.decided_at is distinct from old.decided_at then
    perform public.notify_proof(new.id, 'proof_decision',
      case new.status when 'approved' then 'Approved: ' else 'Changes requested: ' end || new.title, null);
  end if;
  return null;
end;
$$;

delete from public.notification_events where kind in ('proof_mention', 'proof_signoff');
delete from supabase_migrations.schema_migrations where version = '20261130110000';

commit;
