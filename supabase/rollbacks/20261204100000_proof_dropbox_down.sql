-- Undo 20261204100000_proof_dropbox. Removes proof versions that point at Dropbox (the Dropbox files themselves are untouched).

delete from public.proof_versions where dropbox_rev is not null;
alter table public.proof_versions drop constraint proof_versions_one_source;
alter table public.proof_versions drop column dropbox_id, drop column dropbox_rev, drop column dropbox_path;
alter table public.proof_versions alter column storage_path set not null;

delete from supabase_migrations.schema_migrations where version = '20261204100000';
