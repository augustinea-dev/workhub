-- Proofing test: MP4 video proofs. Comments on a video keep the moment they were made (at_seconds).

alter table public.proof_versions drop constraint proof_versions_mime_type_check;
alter table public.proof_versions add constraint proof_versions_mime_type_check
  check (mime_type in ('application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'video/mp4'));

alter table public.proof_comments add column at_seconds numeric(9, 3) check (at_seconds >= 0);

update storage.buckets
   set allowed_mime_types = array['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'video/mp4']
 where id = 'proofs';
