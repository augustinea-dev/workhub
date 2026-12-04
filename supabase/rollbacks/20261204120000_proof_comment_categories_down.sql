-- Undo 20261204120000_proof_comment_categories. Comment categories and reviewer focus are dropped; comments themselves stay.

drop function public.set_proof_comment_category(uuid, text);
drop trigger proof_comments_reply_category on public.proof_comments;
drop function public.proof_reply_category();
alter table public.proof_reviewers drop column focus;
alter table public.proof_comments drop column category;

delete from supabase_migrations.schema_migrations where version = '20261204120000';
