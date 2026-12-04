-- Proof versions can point at a file in the project's Dropbox folder (pinned to one Dropbox revision) instead of the proofs bucket.

alter table public.proof_versions alter column storage_path drop not null;
alter table public.proof_versions
  add column dropbox_id   text,
  add column dropbox_rev  text check (dropbox_rev ~ '^[0-9a-f]{9,64}$'),
  add column dropbox_path text;
alter table public.proof_versions add constraint proof_versions_one_source check (
  (storage_path is null) <> (dropbox_rev is null)
  and (dropbox_id is null) = (dropbox_rev is null)
  and (dropbox_path is null) = (dropbox_rev is null)
);
