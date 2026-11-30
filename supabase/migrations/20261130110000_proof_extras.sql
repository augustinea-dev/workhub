-- Proofing test: highlight areas, @mentions in proof comments, and an optional final sign-off
-- (approvers' approval makes a proof Ready for sign-off; an Admin or the project owner gives the final Approve).

alter type public.proof_status add value if not exists 'ready_for_signoff' before 'approved';

alter table public.proof_comments
  add column style text not null default 'box' check (style in ('box', 'highlight')),
  add column mentions uuid[] not null default '{}';

alter table public.proofs
  add column needs_signoff boolean not null default false;

create function public.clean_proof_mentions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.mentions := coalesce(array(
    select distinct m from unnest(new.mentions) m
      join public.profiles p on p.id = m and p.active
     where m is distinct from new.author_id
  ), '{}');
  return new;
end;
$$;

create trigger proof_comments_clean_mentions
  before insert on public.proof_comments
  for each row execute function public.clean_proof_mentions();

create or replace function public.guard_proof_rename()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null and not public.is_admin()
     and coalesce(current_setting('workhub.proof_status_change', true), '') <> 'on'
     and (to_jsonb(new) - array['title', 'decision_rule', 'needs_signoff', 'updated_at'])
         is distinct from (to_jsonb(old) - array['title', 'decision_rule', 'needs_signoff', 'updated_at']) then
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
  signoff boolean;
  owner uuid;
  req record;
  approvers integer;
  approved integer;
  last_ok record;
  signed record;
  ovr record;
begin
  select v.id into latest from public.proof_versions v where v.proof_id = p_proof order by v.number desc limit 1;
  select pf.decision_rule, pf.needs_signoff, pr.owner_id into rule, signoff, owner
    from public.proofs pf join public.tasks t on t.id = pf.task_id join public.projects pr on pr.id = t.project_id
   where pf.id = p_proof;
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
  select d.profile_id, d.decided_at into signed
    from public.proof_decisions d join public.profiles p on p.id = d.profile_id
   where d.version_id = latest and d.decision = 'approved' and (p.role = 'admin' or p.id = owner)
   order by d.decided_at desc limit 1;
  select d.profile_id, d.decided_at into ovr
    from public.proof_decisions d join public.profiles p on p.id = d.profile_id
   where d.version_id = latest and d.decision = 'approved' and (p.role = 'admin' or p.id = owner)
     and not exists (select 1 from public.proof_reviewers r where r.proof_id = p_proof and r.profile_id = d.profile_id and r.approver)
   order by d.decided_at desc limit 1;
  perform set_config('workhub.proof_status_change', 'on', true);
  if req.profile_id is not null then
    update public.proofs set status = 'changes_requested', decided_by = req.profile_id, decided_at = req.decided_at, updated_at = now()
     where id = p_proof;
  elsif ovr.profile_id is not null then
    update public.proofs set status = 'approved', decided_by = ovr.profile_id, decided_at = ovr.decided_at, updated_at = now()
     where id = p_proof;
  elsif approvers > 0 and ((rule = 'all' and approved >= approvers) or (rule = 'any' and approved >= 1)) then
    if signoff and signed.profile_id is null then
      update public.proofs set status = 'ready_for_signoff', decided_by = last_ok.profile_id, decided_at = last_ok.decided_at, updated_at = now()
       where id = p_proof and status <> 'ready_for_signoff';
    else
      update public.proofs set status = 'approved', decided_by = coalesce(signed.profile_id, last_ok.profile_id),
             decided_at = coalesce(signed.decided_at, last_ok.decided_at), updated_at = now()
       where id = p_proof;
    end if;
  else
    update public.proofs set status = 'in_review', decided_by = null, decided_at = null, updated_at = now()
     where id = p_proof and status <> 'in_review';
  end if;
  perform set_config('workhub.proof_status_change', '', true);
end;
$$;

drop trigger proofs_recompute_rule on public.proofs;
create or replace function public.recompute_proof_on_rule()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.decision_rule is distinct from old.decision_rule or new.needs_signoff is distinct from old.needs_signoff then
    perform public.recompute_proof_status(new.id);
  end if;
  return null;
end;
$$;
create trigger proofs_recompute_rule
  after update of decision_rule, needs_signoff on public.proofs
  for each row execute function public.recompute_proof_on_rule();

drop function public.notify_proof(uuid, text, text, uuid);
create function public.notify_proof(p_proof uuid, p_kind text, p_summary text, p_extra uuid, p_skip uuid[] default '{}')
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
     and r.id is distinct from auth.uid()
     and not (r.id = any (p_skip));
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
  ptitle text;
begin
  select v.proof_id into pid from public.proof_versions v where v.id = new.version_id;
  select pf.title into ptitle from public.proofs pf where pf.id = pid;
  select coalesce(nullif(full_name, ''), email) into who from public.profiles where id = new.author_id;
  if cardinality(new.mentions) > 0 then
    insert into public.notification_events (recipient_id, actor_id, kind, task_id, project_id, proof_id, summary)
    select m, auth.uid(), 'proof_mention', t.id, t.project_id, pid, who || ' mentioned you on ' || ptitle || ': ' || left(new.body, 80)
      from unnest(new.mentions) m, public.proofs pf join public.tasks t on t.id = pf.task_id
     where pf.id = pid;
  end if;
  perform public.notify_proof(pid, 'proof_comment',
    who || case when new.parent_id is null then ' commented on ' else ' replied on ' end || ptitle || ': ' || left(new.body, 80),
    case when new.parent_id is null then null else (select author_id from public.proof_comments where id = new.parent_id) end,
    new.mentions);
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
  if new.status = 'ready_for_signoff' and old.status is distinct from 'ready_for_signoff' then
    insert into public.notification_events (recipient_id, actor_id, kind, task_id, project_id, proof_id, summary)
    select distinct r.id, auth.uid(), 'proof_signoff', t.id, t.project_id, new.id, 'Ready for your sign-off: ' || new.title
      from public.tasks t
      join public.projects pr on pr.id = t.project_id
      cross join lateral (
        select pr.owner_id as id where pr.owner_id is not null
        union select p.id from public.profiles p where pr.owner_id is null and p.role = 'admin' and p.active
      ) r
     where t.id = new.task_id and r.id is distinct from auth.uid();
  elsif new.status in ('approved', 'changes_requested')
        and new.decided_at is not null and new.decided_at is distinct from old.decided_at then
    perform public.notify_proof(new.id, 'proof_decision',
      case new.status when 'approved' then 'Approved: ' else 'Changes requested: ' end || new.title, null);
  end if;
  return null;
end;
$$;
