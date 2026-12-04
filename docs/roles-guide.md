# Workhub: what each access level can do

Working notes for the future onboarding guides. Each section covers one part of Workhub: where to find it, what everyone can do, and what only Admins can do. Keep it in plain language and update it whenever a feature lands or a permission changes.

- **Admin**: everything. Only Admins manage people and access, job roles, teams, holidays, General Time, project name settings and Dropbox, delete projects and clients, delete updates, and approve timesheets (team managers also approve their own team's).
- **PM/Finance**: adds, edits and deactivates clients; creates and edits projects (including status); manages templates; everything a CP can do; Reports and their exports; and proofs the same as an Admin.
- **CP**: creates, edits, reassigns and deletes tasks and subtasks on any project, fills open roles, moves and reorders tasks, and sees the Workload page.
- **User**: everyone else. Works on their tasks, posts updates and logs time.

In the sections below, "Admins, PMs and CPs" means all three of those levels. Admins set each person's level on the Admin page. CPs can work on tasks in any project for now; this may later be limited to their own projects.

Everyone can see all projects and tasks. There is no client access: Workhub is staff only.

---

## Signing in

**Where:** the login page.

- **Everyone:** enter your work email and use the sign-in link that arrives by email. There are no passwords.
- **Admins:** invite new people from the Supabase dashboard (Authentication, Users, Invite user). They appear on the Admin page as a User after they accept.
- People marked inactive can't sign in.

## Finding things: filters and sorting

Filters live in the page address, so a filtered view can be bookmarked or shared, and Back works. Dropdowns apply as soon as you change them; search applies when you press Enter. **Clear filters** resets the view. Exports download exactly what you've filtered to.

- **Everyone:**
  - **Projects:** search by project or client name; filter by Status (Open, All, or one status), Client (including "No client"), Owner (including "No owner") and Project type (including "No type"). Click the Project, Client, Next milestone or Due column headings to sort; click again to reverse.
  - **A project's list view:** filter by Assignee (Everyone, Mine, Unassigned, or a person), Status, and Overdue only. Tasks show in the project's own order by default (select **Task** to return to it); sort by Assignee, Due or Status from the column headings instead. Tasks stay grouped under their milestones, and when sorting by a column, done tasks stay at the bottom unless you sort by status.
  - **My Work:** filter your tasks by project or client (shown once your tasks span more than one project).
- **Admins:** same as everyone.

## My Work (home page)

**Where:** My Work in the sidebar.

- **Everyone:** see your open tasks, grouped into Overdue, Due this week, Later and No due date. Change a task's status from the list. The "Logged this week" card shows your hours for Sunday to Saturday and links to the Time page.
- **Waiting on review:** a list of tasks in the "In review" status, with the people on each task, its due date and a link to the project's Dropbox folder. It only appears when there's something to review.
  - **Admins:** see every task in review, on all projects, and can change their status.
  - **Users:** see tasks in review on projects they own. They can change the status only of tasks they're assigned to; the others show the status as a badge.

## Project names

Every project name is built from its parts, the same way as in Workfront: **reference # _ billing year _ name on project _ title _ name suffix**, for example `973623_2026_The Lanes_Website_TA`.

- **Reference #:** each new project gets the next number automatically. Projects brought over from Workfront keep their Workfront number.
- **Billing year:** the client's billing year, from the project's start date: a calendar year (2026) or a fiscal year (FY27). It can be overridden on a project.
- **Name on project:** the client's name, or the brand the client wants on projects (Maloney Group's projects say "Precizion Partners"). It can be overridden on a project.
- **Title:** what the project is, for example "Website".
- **Name suffix:** TA or TB (they set the proofing flow, still being worked out), HC (hard costs), Monthly (retainer), Initial (setup fee). This is separate from the **Project type** used for reporting (see [Project types](#project-types)).

- **Everyone:** sees these on the project page.
- **Admins only:**
  - Fill them in when creating or editing a project; the name updates as you type and is saved automatically.
  - On each client: set **Brand used in project names** and **Billing year** (calendar, or fiscal from a given month). Changing them updates that client's project names.
  - On the Admin page: set the **Next reference number** (it must stay above every number in use) and manage **Name suffixes** (add, rename the label, retire).
  - To overwrite a project's name at any time (for example, shorter for QuickBooks, or a Workfront import), open Edit, then **Reference number and custom name**, tick **Use a custom name** and type it. It stays exactly as typed until unticked. Both the built name and the custom name show a character count.
  - Starting next year's work early: change **Billing year** and the name rebuilds.

## Projects list

**Where:** Projects in the sidebar.

- **Everyone:** see Open or All projects, each with its client, owner, status, next milestone (with its date and health), open task count and due date.
- **Admins and PMs:** **+ New project**. Set the title, client, name suffix, **Project type** (required), start date, owner, due date and cost code (name on project and billing year fill in from the client). A preview shows the full project name. Optionally pick **Start from template**: a start date is then required, and leaving Due empty uses the template's length.

## Project page

**Where:** open any project.

- **Everyone:**
  - The header shows the owner, due date, hours logged (and billable) and the next milestone.
  - **Budget bar:** hours logged against the task estimates, for example "62 of 80 h · 78%". It adds up the estimates on the project's tasks (subtasks count through their parent). PTO doesn't count. The bar turns amber at 75% and red over 100%, with the hours over. With no estimates yet it says "No task estimates yet". Admins and Users see the same numbers. Passing 75%, 90% and 100% also sends a budget alert (see [Inbox](#inbox)).
  - **Open Dropbox folder** (in the header and Project details) when the project's Dropbox folder has been linked.
  - **List** view: tasks grouped under their milestones. Each milestone shows "3 of 5 done" and its health. Tasks with no milestone are listed under "Not in a milestone".
  - **Board** view: see [Board](#board).
  - Change the status of tasks assigned to you.
- **Admins, PMs and CPs:**
  - Change the status of any task.
  - **Add a task:** title, assignees, start, due, estimate (hours), milestone, and whether the task is itself a milestone.
- **Admins and PMs:**
  - **Edit project** (in the Project details card): name parts, status, owner, client, dates, cost code, description, Dropbox folder link and **Billable** (untick for internal projects; the project's logged time switches with it). Save as template (and, for Admins, Delete) are in the edit view too.
  - **Save as template:** copies the project's top-level tasks (subtasks are skipped), milestones, estimates and assignees into a new template.
- **Admins only:**
  - Delete the project and its tasks.
  - **Create Dropbox folder** (in Project details) for a project with no folder link yet, once Dropbox is connected.

## Project types

The kind of work a project is, for reporting on volumes and hours: Blog, Event, Landing Page, Social Media and so on (the list from the PM, 36 types to start).

- **Everyone:** sees a project's type in Project details and in a **Type** column on the Projects list, can filter the Projects list by it, and gets it in the projects CSV export.
- **Admins and PMs:** every new project must pick one (on **+ New project**). A template can carry a type, which fills it in when the template is picked. **Edit project** changes it, and it can't be cleared once set. Projects created before this have none until someone edits them. **Reports** can be filtered by Project type.
- **Admins only:** manage the list on the Admin page, under **Project types**: add, rename, or untick Active to retire one. Retired types stay on their projects but can't be picked for new ones.

## Project statuses

What each project status does (set by Admins and PMs under **Edit project**):

- **Planning:** for setting up a project. Notifications about it are paused (no assignment, mention or budget notices), it's not on anyone's My Work, it doesn't appear on timesheets, and time can't be logged on it. It does show on the Workload page. When an Admin or PM sets it to **Active**, each person on it gets one notice, for example "You're on 6 tasks in Homepage refresh".
- **Active** and **On hold:** everything works as normal.
- **Complete** and **Cancelled:** read only. Updates and comments can still be posted. Tasks, people and time can't change, and only the status and custom name can be edited (so it can still be renamed for billing). The project leaves My Work and the Workload page. On timesheets its rows stay, locked, for two weeks after the status changed, then roll off. To change anything else, an Admin or PM sets it back to Active first.

## Board

**Where:** a project page, then **Board** at the top right of Tasks.

- **Everyone:**
  - Columns: To do, In progress, In review, Done. Done shows the 10 most recently finished, with "Show all".
  - Filter by **Everyone** or **Mine**, and by milestone.
  - Move cards that are assigned to you: drag them, or use the status menu on the card (works on phones and keyboards). Other cards show "Assignees, PMs and CPs can move".
- **Admins, PMs and CPs:** move any card.

## Assignees

A task can have **several people**, like in Workfront.

- **Everyone:** sees all of a task's assignees (lists and the board show "You, Jeremy" or "Cathy +2"). My Work shows every task you're one of the assignees on, and "Mine" filters do the same. **Any** assignee can change the task's status and tick its subtasks done.
- **Admins, PMs and CPs:** add or remove assignees with the people picker on any task form (type a name, pick from the list; × removes someone). Each person added gets a "You were assigned" notice. Templates (Admins and PMs) have default assignees the same way, and new projects copy them (inactive people are left off).

## Job roles and open work

People hold one or more **job roles** (Designer, Copywriter, Web Ops, Client Partnership, Digital Strategist to start), one of them their main role. A task can be assigned to a role as well as, or instead of, people, like "Resource: Designer" in Workfront.

- **Everyone:**
  - Open roles show next to a task's people, for example "Jeremy, Designer (open)".
  - **My Work → Open work for your roles** lists unfinished tasks waiting for one of your roles. **Take it** puts you on the task (as that role) and removes the open slot. You can only take work for roles you hold.
  - On a task page, the Details card lists open roles with a **Take it** button when it's one of yours.
- **Admins only:**
  - Manage the roles list on the Admin page (add, rename, reorder, retire). Roles still used on tasks can't be deleted, only retired.
  - Give each person their roles and main role (Admin page, **Roles** on each person).
- **Admins, PMs and CPs:**
  - Add open roles to a task (add-task form, or **Edit task**); the same role can be added more than once when several people are needed.
  - **Fill** an open role with a specific person from the task's Details card (people with that role are listed first). They're notified.
  - Templates can have open roles too, and new projects carry them over.

## Task page

**Where:** open any task.

- **Everyone:**
  - Assigned to, due date in plain words ("tomorrow", "overdue by 2 days"), description, subtasks, and for a milestone the tasks in it.
  - Side cards: Details (project, client, a link to the project's Dropbox folder when there is one, status, assignees, milestone), Dates, Hours (planned, logged, yours, remaining), History.
  - Post updates and log time (see below).
- **If you're one of the task's assignees:** a **Your status** bar with one-click To do, In progress, In review and Done.
- **If it isn't:** a note saying who it's assigned to. You can still post updates and log time.
- **Admins, PMs and CPs:**
  - **Edit task** (in the Details card): title, status, start and due dates, assignees, milestone, estimate, description, and whether it's a milestone.
  - **+ Add subtask** under the description.
  - Delete the task.
- **Admins only:** delete updates.

- **Due dates and days off (Admins, PMs and CPs):** a task can't be due on an office closure, or on a day one of its people has a full day of time off logged. The message names who is out. It's checked when you add or edit a task, change its due date, add someone, or fill an open role (and when a User takes open work). Projects made from templates aren't blocked, and time off booked after a task is already due that day isn't blocked either: the Workload page shows it in red.

## Subtasks

**Where:** the Subtasks section on a task page.

- **Everyone:**
  - A subtask is a full task under another task: its own page, status, dates and updates. Subtasks can have their own subtasks, up to **4 levels below a top-level task** (like Workfront's parent task plus 4 levels).
  - **A task with subtasks is a container.** People, open roles and time go on the subtasks that do the work, not on the parent, so a parent doesn't show on timesheets or My Work.
  - A parent's **status follows its subtasks**: Done when all are done, In progress once any has started, otherwise To do. It can't be set by hand.
  - A parent's **start, due and planned hours are calculated from its subtasks** (earliest start, latest due, total hours), all the way up.
  - The parent shows "3 of 5 done" with a progress bar. Tick the box next to a subtask assigned to you to mark it done (tick again to undo).
  - The parent's Hours card counts time logged on every level below it, with an "On subtasks" line.
  - The task page shows the full chain of parents at the top. In a project's list view, each level is indented further, and parents show "On subtasks" instead of people. On the board, parents can't be dragged (their status follows their subtasks).
- **Admins, PMs and CPs:**
  - **Add a subtask** (title, assignees, start, due, planned hours). Dates start as the parent's.
  - **When a task gets its first subtask**, its people, open roles, logged time and any running timer move onto that subtask, so nothing is lost.
  - **Move a task:** on its edit form, pick a **Parent task** (shown as a path, like "QA › Round 1") or **None (top level)**. Its subtasks come with it. Only places it can legally go are listed (not under itself, not past 4 levels). If the new parent had people or time on it, they move onto the moved task.
  - **Reorder:** in a project's list view, hover a task and use the ↑ ↓ buttons to move it among the tasks at the same level (and in the same milestone). They show when the list is in its own order with no filters.
  - Edit or delete subtasks. Deleting a parent also deletes its subtasks, and the button says how many.
  - Calculated dates and hours on a parent can't be edited by hand; change the subtasks instead.
- Milestones can't have subtasks or be subtasks. Subtasks follow their top-level task's milestone.

## Milestones

- **Everyone:** a milestone is a task marked with ◆. Other tasks can belong to it. Health:
  - **On track:** nothing below applies.
  - **At risk:** one of its open tasks is overdue, or due after the milestone date. The reason is shown.
  - **Late:** the milestone date has passed and it isn't done.
- **Admins only:** mark a task as a milestone and choose which milestone a task belongs to. Unmarking a milestone ungroups its tasks.

## Updates and @mentions

**Where:** the Updates section on a task.

- **Everyone:**
  - Post progress notes, questions and handoffs. Updates can't be edited once posted.
  - Type **@** to mention someone (pick from the list by name or email). They get a **Mention** in their inbox, and their name is highlighted in the update.
  - For files, paste a Dropbox link in an update, or open the project's Dropbox folder. Workhub doesn't store files.
  - Web addresses (starting with http://, https:// or www.) in updates and in task and project descriptions become links that open in a new tab.
- **Admins only:** delete updates.

## Logging time

**Quick log on My Work:** every task row has a **Log time** button. It opens a small form under the row (date, hours, note) and logs it without leaving My Work. Dates in the future can't be picked there.

**Where:** the timesheet grid on the Time page, **Log one entry** on the Time page (a project or a General Time item), a task's Time section, My Work, or the timer.

- **Billable is automatic.** Nobody picks a type:
  - Time on a billable project shows as Billable; time on an internal project as Non-billable.
  - **General Time: Agency** items (General Time, IT Tasks, Management Time, Traffic, Training & Conferences, Visioneer Liftoff Meeting) show as Agency: worked, never billable.
  - **General Time: Non-Client** items (Vacation, Sick Leave, Holiday and the rest) show as Time off.
- **Everyone:**
  - Log hours in 15-minute steps with a date and an optional note.
  - Edit or remove your own entries, unless that week's timesheet is submitted or approved.
- **Admins only:** edit or remove anyone's entries (same lock applies), and view anyone's week on the Time page.
- **Team managers:** can view their team members' weeks on the Time page (pick them under Person).

## Timer

**Where:** **Start timer** on each task row in My Work and in the Time card on a task page.

- **Everyone (Admins and Users):**
  - Run one timer at a time, on any task. It shows in the sidebar with the time so far and a **Stop** button, on every page.
  - **Stop** opens a form with the hours filled in (rounded to the quarter hour), Billable, and the date the timer started. Change anything, then **Log time and stop**, or **Discard timer without logging**.
  - Starting a timer on another task while one is running is blocked: stop the first one, then log or discard it.
  - A timer that ran more than 10 hours shows a warning to check the hours first.
  - Timers are private. Nobody else, Admins included, can see, stop or change your timer.
  - The time you log follows the usual rules: a submitted or approved week stays locked, and the form says so.

## Timesheets

**Where:** the Time page. Weeks run Sunday to Saturday (Pacific time), as in Workfront.

- **Everyone:**
  - **The grid:** one row per task, grouped by project, then the General Time rows (Agency, then Non-Client). Columns are Sunday to Saturday, with totals per row and per day. Type hours into the cells and select **Save week**.
    - **Which tasks show:** the tasks you're on that aren't finished, plus finished tasks until a week after their due date (or a week after they were finished, whichever is later), so you can still log late hours. Any task you've logged time on that week always shows.
    - Task rows: every open task you're assigned to, anything you logged time on that week, and **Add a task** for any other open task.
    - **Job role** per task row, starting from your main role.
    - Each project's heading shows its **budget bar** (everyone's hours against the task estimates, the same as on the project page). Hours you type count toward it right away, marked "unsaved" until you save, so you can see if the week puts the project over. Projects without estimates show no bar.
    - Under each task you're assigned, **allocated hours**: your share of the task's estimate (split evenly among its assignees and open roles, the same split Reports uses) against everything you've logged on it, for example "6 of 8 h allocated". Hours you type count right away. It turns red with the hours over. Parent tasks with estimated subtasks show it on the subtasks instead. Admins viewing someone's sheet see that person's numbers.
    - To add a note, hover an hours box and select the pencil in its corner, or press Enter in the box. The note opens right next to the box; Enter or **Done** closes it, and it's saved with the week. Boxes with a note show a blue pencil, and hovering it shows the note.
    - **Save week** and **Add a task** stay pinned to the bottom of the screen on a long sheet.
    - Changing a cell sets that day's total for the row. If the day had several entries (from the timer, say), they become one, keeping their notes.
    - Holidays from the Admin page are shaded, and their **Holiday** hours are filled in (your daily hours). Save the week to keep them.
    - You're warned before leaving the page with unsaved edits.
  - **Log one entry** under the grid still adds a single entry the old way.
- **Planning time off:** go to the week with the → arrow on the Time page and enter the hours in the right General Time row (Vacation, Sick Leave, Flex Day and so on), then **Save week**. A half day is just fewer hours. You can't submit a future week, but the hours count right away: the Workload page shows the day as out, Reports take it out of available hours, and tasks can't be made due that day.
  - The **Timesheet** panel shows the week's status: Open, Submitted, Approved or Returned.
  - **Submit for approval** once you've saved at least your hours per week (40 unless an Admin set something else). Time off and Holiday count. Weeks that haven't started can't be submitted, but you can fill in time off ahead.
  - Submitted and approved weeks are **locked**: no adding, editing or removing time.
  - **Recall to edit** a submitted week until an Admin decides.
  - A **returned** week shows the Admin's note. Fix it and submit again.
  - You get an inbox notice when your week is approved, returned or reopened.
- **Admins only:**
  - **Approvals** (button on the Time page, with a count): every submitted week, with total and billable hours. **Review** opens the week; **Approve** from the list or the week.
  - **Return** a week with a note (required) so the person can fix it.
  - **Reopen** an approved week to allow changes. An Admin must reopen a week before changing its time.
- **Team managers (Admins or Users):** the same Approvals, Return and Reopen for the members of teams they manage, never for their own week. Approvals shows only their team, with a Team filter if they manage more than one.
  - Set each person's **hours per week** on the Admin page (lower it for part-time staff).

## Proofs (test, hidden unless turned on)

**Where:** a **Proofs** card on each task, when proofing is turned on (setting `PROOFING`: `all`, or `admins` for Admins only).

**PMs** can do everything on proofs that an Admin can (decide and override, sign off, manage reviewers and guests, delete proofs and comments). CPs work with proofs like Users.

- **Add a proof (Admins and the task's people):** a PDF, PNG, JPG, WebP or **MP4 video**, two ways:
  - **From Dropbox** (the default): **Browse the project's Dropbox folder** lists those files in the project's folder and its subfolders, newest first, with a filter. Pick one and **Add proof**. Nothing is copied and there's no size limit. Each version is locked to the file as it was when picked: overwriting it in Dropbox later doesn't change what was reviewed (add it again as a new version), and renaming or moving it doesn't break the proof. The project needs a Dropbox folder that Workhub's Dropbox connection can open (the ones Workhub creates).
  - **Upload a file:** up to 50 MB, stored in Workhub.
  - **Add a new version** (on the proof) works the same way, keeps earlier versions and their comments, and sets the proof back to In review.
- **Reviewers (Admins, the project owner, the task's people and whoever added the proof manage them):** add people as **Reviewer** (comments) or **Reviewer & Approver** (comments and decides), change their role or remove them. Each approver's decision on the latest version shows, with "Approved by X of Y". **Decision rule:** every approver must approve (default) or one approval is enough. Any **Request changes** wins. A new version starts the round again.
- **Needs final sign-off** (optional tickbox on the Reviewers card): when the approvers have approved, the proof becomes **Ready for sign-off** and the project owner (or the Admins, if there's no owner) gets a notice. An Admin or the project owner then clicks **Sign off and approve**.
- **Comments (people on the project: the task's people, anyone assigned to a task in the project, the project owner, reviewers and Admins):** click to pin a numbered comment, or drag across an area to **Highlight** it in yellow (or **Outline** it with a box). Type **@** to mention someone or a team; they get a "mentioned you" notice. Reply, **Resolve** (or Reopen), and delete your own comments (Admins can delete any). Resolved comments hide unless you tick **Show resolved**. Pick an earlier version to see its comments.
- **Guests (people outside Augustine, managed by Admins and the project owner):** on the Guests card, add a guest's name, email, company and role (Reviewer, or Reviewer & Approver), then **copy their private link** and send it to them (Workhub doesn't email it yet). The link opens just that proof, with no Workhub account: the latest version, pins and highlights, replies, and Approve or Request changes for approvers. Guests can't resolve or delete comments, and never see comments marked **Internal**. Guests can @mention only the people on that proof (its reviewers, the task's people and the project owner), shown by name only, and the person gets the usual mention notice. Links work for 30 days; **New link** replaces the old one and **Revoke** turns it off. The card shows each guest's decision and when they last opened it, and every view, comment and decision is logged. Guest comments and decisions show their name and company with a **Guest** tag, and count like any approver's.
- **Video proofs (MP4):** the video plays in the proof with its own controls: Play/Pause, frame back and forward, a timeline you can drag, the time and speed (0.5x to 2x). Click the video (or press Space) to play or pause. **Pause on a frame, then click to pin a comment or drag to mark an area**; the comment keeps that moment (for example "at 0:42"). Pins show only around their moment. Each comment is a numbered marker on the timeline: select it, or the comment in the list, to jump there. Guests review videos the same way. Videos must be MP4 (H.264), the usual export; other formats can't be added.
- **Comment categories:** every comment has one: **General** (default), **Visual**, **Audio**, **Copy/Text**, **Technical** or **Brand/Legal**, picked under the comment box (guests too). Replies follow their comment. Each comment shows its category; its author, Admins and PMs can change it from that label. Chips above the list (All, then each category in use, with open counts) filter the list, the pins and the video timeline markers; a new comment starts in the category being filtered.
- **Reviewer focus:** on the Reviewers card, whoever manages reviewers can give each one a focus (Visual, Audio, Copy/Text, Technical, Brand/Legal, or Any). Their new comments start in that category.
- **Compare side by side** (anyone who can open the proof, when it has two or more versions): the button next to the version list opens two versions next to each other, the one being viewed and the one before it by default. Pick either side's version or **Swap**. Videos share one set of controls (Play both, frame back and forward, timeline, speed) and stay in sync; **Sound** picks which side you hear. Each side's comments are listed under it and marked on the shared timeline (left above, right below); select one to jump both videos there. PDFs and images scroll together (**Link scrolling** turns it off). Comparing is view only: open the proof to comment or decide.
- **Internal comments:** when a proof has guests, staff can tick **Internal (hidden from guests)** on a new comment; replies under it stay internal.
- **Decisions:** approvers see **Your decision** (Approve or Request changes). Admins and the project owner can always decide outright (it overrides the approvers) and set a proof **Back to In review**.
- Complete or Cancelled projects: no new proofs, versions or decisions; comments still work.
- Admins can rename and delete a proof (deleting removes its uploaded files, versions and comments; files picked from Dropbox stay in Dropbox).
- **Proofs page** (sidebar): every proof with its project, task, latest version, open comments on that version and status; filter Not approved (default), In review, Changes requested, Ready for sign-off, Approved or All.
- **Notices** (Inbox, marked Proof): being added as a reviewer, @mentions, and Ready for sign-off go to the person concerned; a new version (v2 and later), a new comment or reply, and a decision go to the reviewers, the task's people, the project owner and whoever added the proof (a reply also reaches the comment's author), never to the person who did it. Opening one goes to the proof. Projects in Planning stay quiet.
- **While proofing is off for someone** (for example `PROOFING=admins` and they're a User), their proof notices are hidden from the Inbox and its count, and an old proof link takes them to the task with a note instead of a "not found" page.

## Exports (CSV)

Files open in Excel or Google Sheets.

- **Everyone:**
  - **Projects:** the **Export CSV** button on the Projects page exports the list you're viewing (Open or All): client, owner, status, dates, next milestone, task counts, hours and billable hours.
  - **A project's tasks:** the **Export CSV** button on a project page, next to List | Board: type, milestone, parent task, assignees, status, dates, estimate, hours logged and completed date.
  - **Your time:** **Export to CSV** at the bottom of the Time page. Pick a date range, up to a year. Each row has the date, client, project, task, hours, hour type, billable (yes/no), note and that week's timesheet status.
- **Admins only:** in the time export, choose one person or **Everyone**.

## Teams

- **Everyone:** type **@** in an update and pick a team (for example "@Design team") to mention every member at once. The Assignee filter on a project's list and the Owner filter on the Projects list include teams.
- **Team managers:** approve, return and reopen their members' timesheets (see Timesheets).
- **Admins only:** create teams on the Admin page, set a manager (optional), add or remove members, and make a team inactive. Tasks can't be assigned to a whole team yet; use open roles for that.

## Inbox

**Where:** Inbox in the sidebar (the badge shows unread).

- **Everyone:** notices for tasks assigned to you, new updates on tasks you're involved in (an assignee, the project owner, or you've posted), mentions, and timesheet decisions. Opening one marks it read and takes you to the task, week or project. **Mark all read** clears the badge.
- **Filters:** a row of chips at the top, each with its unread count: **All**, **Needs action** (review requests, Ready for your sign-off, and returned timesheets; its count is red), **Mentions**, **Assigned**, **Task updates**, **Proofs** (when proofing is on), **Timesheets** and **Budget**. **Unread only** hides what you've already opened. The filter stays in the page link, so a filtered view can be bookmarked.
- **Labels:** each notice is tagged with what it is: Review, Sign-off, Returned, Mention, Assigned, Update, Comment, New version, Approved, Changes, Timesheet or Budget.
- **Budget alerts** (labelled Budget): sent once when a project's logged hours pass 75%, 90% and 100% of its task estimates (PTO doesn't count). If several levels are passed at once, only the highest is sent. If the estimates go up and the project drops back below a level, that level can be sent again later.
  - **Admins:** get them for every project.
  - **Users:** get them only for projects they own.
- **Notification settings** (Inbox → Settings, or under your name in the sidebar): turn each kind of notice on or off. "Timesheet returned" is always on so a returned week isn't missed.

## Templates (Admins and PMs)

**Where:** Templates in the sidebar.

- Create a template, then add its tasks: title, **Parent task**, **Starts on day** (working days after the project starts; 0 is the first day), **Planned Duration** (in working days, half days allowed, like 0.5), **Planned Hours**, type (Task, Milestone, or part of a milestone), default assignees and open roles, and description.
- **Laid out like Workfront:** a numbered list with **#, Name, Assignments, Planned Duration, Planned Hours** and the dates for the preview start. Subtasks are indented under their parent, up to 4 levels below a top-level task.
- **Parent tasks add up their subtasks:** Planned Duration runs from the earliest start to the latest finish, and Planned Hours is the total. Their start, duration and hours can't be typed in, and people and open roles go on the subtasks (when a task gets its first subtask, its people and roles move down onto it).
- **Edit** opens a task's form in place. **+ Subtask** adds a task under that row.
- **Preview dates for a start on** shows the real dates for any start date.
- Use a template from **+ New project** on the Projects page. The whole structure is copied, with dates from the start date. Default assignees who are inactive are left Unassigned. **Save as template** on a project copies its full structure (and project type) back into a new template. A template can have a **Project type**, filled in on new projects made from it.
- Working days skip weekends and the holidays on the Admin page.
- Changing or deleting a template doesn't affect projects already created from it.
- CPs and Users don't see templates.

## Reports (Admins and PMs)

**Where:** Reports in the sidebar. CPs and Users don't see the link, and the page and its export turn them away.

- **Utilization**, with four views:
  - **By person:** one row per person.
  - **By job role:** people grouped under their main role, with a total per role. Open roles on tasks show as hours "not yet assigned" for that role.
  - **By project:** each project's estimate, planned and worked hours in the dates, hours logged to date and budget used (the same number as the project's budget bar).
  - **By task:** each task with its people under it. **Allocated** is the person's share of the estimate (the same number as "allocated" on their timesheet), then planned and worked hours in the dates, everything they've logged on it to date, and **Used** (worked to date ÷ allocated, amber from 75%, red over 100%). Hours logged by someone not on the task show as "Not allocated". Open roles and tasks with nobody on them are listed too. Filter by **Person** as well as team.
- **What the numbers mean:**
  - **Available:** the person's hours per week spread over the working days in the dates (weekends and holidays left out), minus PTO they logged.
  - **Planned:** each task's estimate spread evenly over the working days from its start to its due date, split equally among its people and open roles. A task with only one date puts all its hours on that day. A parent task whose subtasks have estimates is counted through the subtasks.
  - **Worked** (everything but PTO) and **Billable**, as logged, whether or not the week is submitted.
  - **Planned util.** (planned ÷ available, red over 100%), **Actual util.** (worked ÷ available) and **Billable util.** (billable ÷ available).
- **Future dates work:** pick next week or next month to see planned load against capacity before the work happens.
- **Break down** by week or month to see each period side by side. Each cell shows planned ÷ available, the hours, and what was worked so far.
- **Unscheduled:** open tasks with estimates but no dates are listed below the report, since they can't be placed on the calendar.
- **Filters:** this, last or next week; this, last or next month; custom dates; a team; and a **Project type** (counts only hours and plans on projects of that type; time off still counts against available hours).
- **Export CSV** follows the view, dates, team, person and breakdown.

- **Open timesheets** (the second tab on Reports): everyone's timesheet for the last 4, 8, 13 or 26 finished weeks, one column per week. Each week shows **Approved**, **Waiting** (submitted, needs approval), **Returned** or **Missing** (not submitted), with hours logged against the person's weekly hours (red when short). Weeks before someone joined show a dash, and this week is left out until it ends. Totals at the top, a **Team** filter, **With open weeks** (default) or **Everyone**, and **Export CSV** (one row per person and week). Admins can select a week to open that timesheet. PMs can see every timesheet's status here but can't approve; approving stays with Admins and team managers.

- **Non-client hours** (the third tab on Reports): hours logged to General Time rows (internal Agency work, time off, holidays) for any date range, one row per person and one column per General Time row, grouped Agency and Non-Client, with totals. **Show** narrows it to Agency work, Time off or Holidays; there's a **Team** filter and **Export CSV** (the same table). Only rows and people with hours are shown. Client project time stays in Utilization.

- **Project types** (the fourth tab on Reports): for any date range, each project type with how many projects **Started** (start date in the range, or created date when there's none), were **Open** (Active or On hold at some point in the range) and were **Completed** (marked Complete in the range), plus hours and billable hours logged on them in the range. "Not set" collects projects without a type. Filter by **Client**; select a type to open the Projects list filtered to it. **Export CSV** matches the table.

## Workload (Admins, PMs and CPs)

- **What it shows:** everyone's planned hours, day by day, starting this week and showing 3 weeks. Scroll right (or select **Show 3 more weeks**) to keep going, up to a year. The arrows move a week at a time; **This week** jumps back. Filter by **Team**.
- **Each day:** the hours planned from task estimates (the same split as Reports: each task's estimate shared evenly among its people and open roles, over its working days from start to due). Blue is within the person's hours for that day, red is over. Weekends are hatched, holidays say **Holiday**, and a day fully taken by logged time off says **Off**.
- **Select a day** to see its tasks with their hours; each task links to its page.
- **Expand a person** (the arrow by their name, or **Expand all**) to see each of their tasks as a bar from its start to its due date, with their share of its hours. A bar that runs past the dates shown has a flat edge. Select a bar or task name to open the task.
- **Time off:** hours logged in a time off row (Vacation, Sick Leave, and so on), including future ones, take the day's available hours down and show the row's name on the day, shaded purple when it covers the whole day. Planned work on that day turns red.
- **Unassigned work** (top row): hours on open roles and on tasks with nobody on them. Hidden when filtering by team.
- Finished tasks, and parent tasks whose subtasks have estimates, aren't counted. Tasks with an estimate but no dates are listed under Unscheduled in Reports.
- **Users:** can't open it. It's read only for everyone.

## Clients

**Where:** Clients in the sidebar.

- **Everyone:** see each client with its active and total projects. Select a client (or **View projects**) to see its projects on the Projects page.
- **Admins and PMs:** add and rename clients, and set each client's brand used in project names and billing year. **+ New project** on a client opens the new project form with that client picked.
- **Admins only:** **Delete** appears only for a client with no projects; move or delete its projects first. Projects are linked to a client when they're created or edited.
- **Deactivate a client (Admins and PMs):** **Deactivate** keeps the client and all its projects, time and history, but hides it from the client list when creating a project, and no project can be moved to it. It's listed at the bottom marked **Inactive**. **Reactivate** brings it back.

## Admin page (Admins only)

**Where:** Admin in the sidebar.

- **People:** edit name, roles (with a main role), hours per week, access (Admin, PM/Finance, CP or User) and Active. You can't remove your own admin access.
- **Job roles:** the list of roles people can hold and tasks can ask for.
- **General Time:** the timesheet rows that aren't on a project, in two groups (Agency and Non-Client). Each counts as Agency work (worked, never billable), Time off or Holiday. Rename, regroup or untick Active to hide one; logged time is kept.
- **Holidays:** days the agency is closed. Add one day, or a From and To range such as Thanksgiving, Nov 25 to Nov 27 (weekends are skipped, days already on the list are left as they are). A range shows as one line and is removed in one click. Template dates skip them, and Reports leave them out of available and planned hours. Adding one doesn't move dates on existing projects. Everyone can see holidays; only Admins add or remove them.
- **Project types:** the list of project types for reporting (add, rename, retire), with how many projects use each.
- **Project names:** the next reference number, and the list of name suffixes.
- **Dropbox:** connect Workhub to Dropbox once for the agency. After that, each new project gets a folder (client, then project name) and its link fills in automatically. If a folder can't be made, the project is still created and you see why. Disconnect stops new folders; existing links keep working.
- **Recent changes:** the latest changes across Workhub and who made them.

## Good to know

- **Editing:** everyone sees the same task and project pages. Admins change things with **Edit task** / **Edit project** (top of the Details card), then **Save** or **Cancel**. Clients are edited the same way with **Edit** on each row.
- **Deleting** always asks first ("Delete this task? This can't be undone."), with **Yes, delete** and **Cancel**. Update Delete buttons only show when you point at an update.
- **Messages** like "Saved" or an error pop up in the bottom-right corner. Saved messages fade after a few seconds; errors stay until you close them.

- **Live updates:** pages refresh on their own when someone else changes a task, update, timesheet or your inbox.
- **Safe saves:** if someone else saved first, you'll see a message and nothing is overwritten. Make your change again.
- **Time zone:** "today" and "this week" use Pacific time.
- **Not yet available:** email notifications, Microsoft sign-in, file storage (use Dropbox links).
