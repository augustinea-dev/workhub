-- Undoes 20261130120000_proof_guests: removes guests, their comments, decisions and log, and Internal flags,
-- and puts back the earlier pin, status and notice functions. Run as one script.
begin;

delete from public.proof_comments where guest_id is not null;
delete from public.proof_decisions where guest_id is not null;
drop trigger if exists proof_guests_recompute on public.proof_guests;
drop function if exists public.guest_decide_proof(uuid, public.proof_status);
alter table public.proofs drop column if exists decided_guest_id;
alter table public.proof_decisions drop constraint if exists proof_decisions_guest_once, drop constraint if exists proof_decisions_who, drop column if exists guest_id;
alter table public.proof_decisions alter column profile_id set not null;
alter table public.proof_comments drop constraint if exists proof_comments_author, drop column if exists guest_id, drop column if exists internal;
alter table public.proof_comments alter column author_id set not null;
drop table if exists public.proof_guest_log;
drop table if exists public.proof_guests;

create or replace function public.number_proof_pin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.author_id := coalesce(auth.uid(), new.author_id);
  new.resolved_at := null;
  new.resolved_by := null;
  if new.parent_id is null then
    perform 1 from public.proof_versions where id = new.version_id for update;
    select coalesce(max(pin), 0) + 1 into new.pin from public.proof_comments where version_id = new.version_id and parent_id is null;
  else
    new.pin := null;
    if not exists (
      select 1 from public.proof_comments c
       where c.id = new.parent_id and c.version_id = new.version_id and c.parent_id is null
    ) then
      raise exception 'Replies go on a pin on the same version.';
    end if;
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

delete from supabase_migrations.schema_migrations where version = '20261130120000';

commit;
