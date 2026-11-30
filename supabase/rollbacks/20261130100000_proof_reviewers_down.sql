-- Undoes 20261130100000_proof_reviewers: removes reviewers, per-person decisions, the decision rule and
-- area boxes, and puts back the earlier decide, rename-guard and notice functions. Run as one script.
begin;

drop trigger if exists proof_reviewers_notify on public.proof_reviewers;
drop trigger if exists proofs_recompute_rule on public.proofs;
drop trigger if exists proof_reviewers_recompute on public.proof_reviewers;
drop function if exists public.notify_proof_reviewer();
drop function if exists public.recompute_proof_on_rule();
drop function if exists public.recompute_proof_after_change();
drop table if exists public.proof_decisions;
drop table if exists public.proof_reviewers;
drop function if exists public.recompute_proof_status(uuid);

drop policy if exists "proof comments add" on public.proof_comments;
create policy "proof comments add" on public.proof_comments for insert to authenticated
  with check (public.is_active_user() and author_id = (select auth.uid()));
drop function if exists public.can_comment_proof(uuid);
drop function if exists public.can_manage_proof(uuid);

alter table public.proof_comments drop constraint if exists proof_comments_box;
alter table public.proof_comments drop column if exists w, drop column if exists h;
alter table public.proofs drop column if exists decision_rule;

create or replace function public.decide_proof(p_proof uuid, p_status public.proof_status)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  st public.project_status;
begin
  if not public.can_decide_proof(p_proof) then
    raise exception 'Only an Admin or the project owner can decide on a proof.';
  end if;
  select p.status into st
    from public.proofs pf join public.tasks t on t.id = pf.task_id join public.projects p on p.id = t.project_id
   where pf.id = p_proof;
  if st in ('complete', 'cancelled') then
    raise exception 'This project is %, so its proofs can''t change. Set it back to Active first.', initcap(st::text);
  end if;
  perform set_config('workhub.proof_status_change', 'on', true);
  update public.proofs
     set status = p_status,
         decided_by = case when p_status = 'in_review' then null else auth.uid() end,
         decided_at = case when p_status = 'in_review' then null else now() end,
         updated_at = now()
   where id = p_proof;
  perform set_config('workhub.proof_status_change', '', true);
end;
$$;

create or replace function public.guard_proof_rename()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null and not public.is_admin()
     and coalesce(current_setting('workhub.proof_status_change', true), '') <> 'on'
     and (to_jsonb(new) - array['title', 'updated_at']) is distinct from (to_jsonb(old) - array['title', 'updated_at']) then
    raise exception 'Use the decision buttons to change a proof''s status.';
  end if;
  return new;
end;
$$;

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
      union select pr.owner_id
      union select pf.created_by
      union select p_extra
    ) r
    join public.profiles p on p.id = r.id and p.active
   where pf.id = p_proof
     and r.id is distinct from auth.uid();
end;
$$;

delete from public.notification_events where kind = 'proof_request';
delete from supabase_migrations.schema_migrations where version = '20261130100000';

commit;
