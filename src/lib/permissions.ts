import { canEditTasks } from "@/lib/roles";
import type { Profile } from "@/lib/types";

/** Who may change a task's status: Admins, PMs, CPs, or any of its assignees. Must match the tasks RLS update policy. */
export function canChangeStatus(me: Pick<Profile, "id" | "role">, task: { assignee_ids: string[] }): boolean {
  return canEditTasks(me.role) || task.assignee_ids.includes(me.id);
}
