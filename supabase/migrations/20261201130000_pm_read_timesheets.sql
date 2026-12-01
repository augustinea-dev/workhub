-- PM/Finance can see everyone's timesheet status (read only) for the Open Timesheets report. Approving stays Admin and team manager.

alter policy "read own, managed or admin timesheets" on public.timesheets
  using (user_id = (select auth.uid()) or public.can_manage_work() or public.manages(user_id));
