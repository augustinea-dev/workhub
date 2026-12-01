-- Undo 20261201130000_pm_read_timesheets.

alter policy "read own, managed or admin timesheets" on public.timesheets
  using (user_id = (select auth.uid()) or public.is_admin() or public.manages(user_id));

delete from supabase_migrations.schema_migrations where version = '20261201130000';
