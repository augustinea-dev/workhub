-- Proof comment categories (Visual, Audio, Copy/Text, Technical, Brand/Legal, General) and an optional focus per reviewer.

alter table public.proof_comments
  add column category text not null default 'general'
  check (category in ('general', 'visual', 'audio', 'copy', 'technical', 'brand'));

alter table public.proof_reviewers
  add column focus text check (focus in ('visual', 'audio', 'copy', 'technical', 'brand'));

create function public.proof_reply_category()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.parent_id is not null then
    select c.category into new.category from public.proof_comments c where c.id = new.parent_id;
    new.category := coalesce(new.category, 'general');
  end if;
  return new;
end;
$$;

create trigger proof_comments_reply_category
  before insert on public.proof_comments
  for each row execute function public.proof_reply_category();

create function public.set_proof_comment_category(p_comment uuid, p_category text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  author uuid;
begin
  if not public.is_active_user() then
    raise exception 'Sign in to change comments.';
  end if;
  if p_category is null or p_category not in ('general', 'visual', 'audio', 'copy', 'technical', 'brand') then
    raise exception 'Pick a category.';
  end if;
  select c.author_id into author from public.proof_comments c where c.id = p_comment and c.parent_id is null;
  if not found then
    raise exception 'That comment no longer exists.';
  end if;
  if author is distinct from auth.uid() and not public.can_manage_work() then
    raise exception 'Only the comment''s author, Admins and PMs can change its category.';
  end if;
  update public.proof_comments set category = p_category where id = p_comment or parent_id = p_comment;
end;
$$;

revoke execute on function public.set_proof_comment_category(uuid, text) from public, anon;
grant execute on function public.set_proof_comment_category(uuid, text) to authenticated;
