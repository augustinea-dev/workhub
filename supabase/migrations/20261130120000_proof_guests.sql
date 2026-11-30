-- Proofing test: guest reviewers outside Augustine. Each guest has a private, expiring, revocable link
-- (only its hash is stored). Guests act through server code using the secret key, never a Workhub login.
-- Staff can mark comments Internal so guests never see them.

create table public.proof_guests (
  id            uuid primary key default gen_random_uuid(),
  proof_id      uuid not null references public.proofs (id) on delete cascade,
  name          text not null check (length(trim(name)) > 0),
  email         text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  company       text,
  approver      boolean not null default false,
  token_hash    text not null unique,
  expires_at    timestamptz not null,
  revoked_at    timestamptz,
  last_seen_at  timestamptz,
  invited_by    uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now(),
  unique (proof_id, email)
);

create table public.proof_guest_log (
  id          uuid primary key default gen_random_uuid(),
  guest_id    uuid not null references public.proof_guests (id) on delete cascade,
  proof_id    uuid not null references public.proofs (id) on delete cascade,
  action      text not null check (action in ('invited', 'new_link', 'viewed', 'commented', 'approved', 'changes_requested', 'revoked')),
  version_id  uuid references public.proof_versions (id) on delete set null,
  at          timestamptz not null default now()
);

create index proof_guest_log_proof_idx on public.proof_guest_log (proof_id, at desc);

alter table public.proof_comments
  alter column author_id drop not null,
  add column guest_id uuid references public.proof_guests (id) on delete cascade,
  add column internal boolean not null default false,
  add constraint proof_comments_author check (author_id is not null or guest_id is not null);

alter table public.proof_decisions
  alter column profile_id drop not null,
  add column guest_id uuid references public.proof_guests (id) on delete cascade,
  add constraint proof_decisions_who check ((profile_id is null) <> (guest_id is null)),
  add constraint proof_decisions_guest_once unique (version_id, guest_id);

alter table public.proofs
  add column decided_guest_id uuid references public.proof_guests (id) on delete set null;

alter table public.proof_guests enable row level security;
alter table public.proof_guest_log enable row level security;

create policy "proof guests read" on public.proof_guests for select to authenticated using (public.is_active_user());
create policy "proof guests add" on public.proof_guests for insert to authenticated
  with check (public.can_decide_proof(proof_id) and invited_by = (select auth.uid()));
create policy "proof guests change" on public.proof_guests for update to authenticated
  using (public.can_decide_proof(proof_id)) with check (public.can_decide_proof(proof_id));
create policy "proof guests remove" on public.proof_guests for delete to authenticated
  using (public.can_decide_proof(proof_id));

create policy "proof guest log read" on public.proof_guest_log for select to authenticated using (public.is_active_user());

create or replace function public.number_proof_pin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  parent public.proof_comments;
begin
  new.author_id := coalesce(auth.uid(), new.author_id);
  if auth.uid() is not null then
    new.guest_id := null;
  end if;
  new.resolved_at := null;
  new.resolved_by := null;
  if new.parent_id is null then
    perform 1 from public.proof_versions where id = new.version_id for update;
    select coalesce(max(pin), 0) + 1 into new.pin from public.proof_comments where version_id = new.version_id and parent_id is null;
  else
    new.pin := null;
    select * into parent from public.proof_comments c where c.id = new.parent_id and c.version_id = new.version_id and c.parent_id is null;
    if not found then
      raise exception 'Replies go on a pin on the same version.';
    end if;
    if new.guest_id is not null and parent.internal then
      raise exception 'Replies go on a pin on the same version.';
    end if;
    new.internal := parent.internal;
  end if;
  if new.guest_id is not null then
    new.internal := false;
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
  select d.profile_id, d.guest_id, d.decided_at into req
    from public.proof_decisions d where d.version_id = latest and d.decision = 'changes_requested'
   order by d.decided_at desc limit 1;
  select (select count(*) from public.proof_reviewers where proof_id = p_proof and approver)
       + (select count(*) from public.proof_guests g where g.proof_id = p_proof and g.approver and g.revoked_at is null)
    into approvers;
  select (select count(*) from public.proof_decisions d
            join public.proof_reviewers r on r.proof_id = p_proof and r.profile_id = d.profile_id and r.approver
           where d.version_id = latest and d.decision = 'approved')
       + (select count(*) from public.proof_decisions d
            join public.proof_guests g on g.id = d.guest_id and g.approver and g.revoked_at is null
           where d.version_id = latest and d.decision = 'approved')
    into approved;
  select d.profile_id, d.guest_id, d.decided_at into last_ok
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
  if req.decided_at is not null then
    update public.proofs set status = 'changes_requested', decided_by = req.profile_id, decided_guest_id = req.guest_id,
           decided_at = req.decided_at, updated_at = now()
     where id = p_proof;
  elsif ovr.profile_id is not null then
    update public.proofs set status = 'approved', decided_by = ovr.profile_id, decided_guest_id = null, decided_at = ovr.decided_at, updated_at = now()
     where id = p_proof;
  elsif approvers > 0 and ((rule = 'all' and approved >= approvers) or (rule = 'any' and approved >= 1)) then
    if signoff and signed.profile_id is null then
      update public.proofs set status = 'ready_for_signoff', decided_by = last_ok.profile_id, decided_guest_id = last_ok.guest_id,
             decided_at = last_ok.decided_at, updated_at = now()
       where id = p_proof and status <> 'ready_for_signoff';
    else
      update public.proofs set status = 'approved',
             decided_by = coalesce(signed.profile_id, last_ok.profile_id),
             decided_guest_id = case when signed.profile_id is null then last_ok.guest_id end,
             decided_at = coalesce(signed.decided_at, last_ok.decided_at), updated_at = now()
       where id = p_proof;
    end if;
  else
    update public.proofs set status = 'in_review', decided_by = null, decided_guest_id = null, decided_at = null, updated_at = now()
     where id = p_proof and status <> 'in_review';
  end if;
  perform set_config('workhub.proof_status_change', '', true);
end;
$$;

create trigger proof_guests_recompute
  after insert or update of approver, revoked_at or delete on public.proof_guests
  for each row execute function public.recompute_proof_after_change();

create function public.guest_decide_proof(p_guest uuid, p_status public.proof_status)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.proof_guests;
  latest uuid;
  st public.project_status;
begin
  if p_status not in ('approved', 'changes_requested') then
    raise exception 'Guests can approve or request changes.';
  end if;
  select * into g from public.proof_guests where id = p_guest;
  if not found or g.revoked_at is not null or g.expires_at < now() or not g.approver then
    raise exception 'This review link can''t make decisions.';
  end if;
  select p.status into st
    from public.proofs pf join public.tasks t on t.id = pf.task_id join public.projects p on p.id = t.project_id
   where pf.id = g.proof_id;
  if st in ('complete', 'cancelled') then
    raise exception 'This proof is closed.';
  end if;
  select v.id into latest from public.proof_versions v where v.proof_id = g.proof_id order by v.number desc limit 1;
  insert into public.proof_decisions (proof_id, version_id, guest_id, decision)
  values (g.proof_id, latest, g.id, p_status)
  on conflict (version_id, guest_id) do update set decision = excluded.decision, decided_at = now();
  insert into public.proof_guest_log (guest_id, proof_id, action, version_id) values (g.id, g.proof_id, p_status::text, latest);
  perform public.recompute_proof_status(g.proof_id);
end;
$$;

revoke execute on function public.guest_decide_proof(uuid, public.proof_status) from public, anon, authenticated;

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
  if new.guest_id is not null then
    select g.name || coalesce(' (' || g.company || ')', ' (guest)') into who from public.proof_guests g where g.id = new.guest_id;
  else
    select coalesce(nullif(full_name, ''), email) into who from public.profiles where id = new.author_id;
  end if;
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
declare
  who text;
begin
  if new.decided_guest_id is not null then
    select ' by ' || g.name || coalesce(' (' || g.company || ')', ' (guest)') into who from public.proof_guests g where g.id = new.decided_guest_id;
  end if;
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
      case new.status when 'approved' then 'Approved: ' else 'Changes requested: ' end || new.title || coalesce(who, ''), null);
  end if;
  return null;
end;
$$;
