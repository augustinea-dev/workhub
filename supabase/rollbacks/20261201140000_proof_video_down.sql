-- Undo 20261201140000_proof_video. Removes video proof versions first (empty their files from the proofs bucket by hand).

delete from public.proof_versions where mime_type = 'video/mp4';
alter table public.proof_comments drop column at_seconds;
alter table public.proof_versions drop constraint proof_versions_mime_type_check;
alter table public.proof_versions add constraint proof_versions_mime_type_check
  check (mime_type in ('application/pdf', 'image/png', 'image/jpeg', 'image/webp'));
update storage.buckets
   set allowed_mime_types = array['application/pdf', 'image/png', 'image/jpeg', 'image/webp']
 where id = 'proofs';

delete from supabase_migrations.schema_migrations where version = '20261201140000';
