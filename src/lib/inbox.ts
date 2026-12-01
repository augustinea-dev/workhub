export type InboxFilter = "needs_action" | "mentions" | "assigned" | "updates" | "proofs" | "timesheets" | "budget";

export const INBOX_FILTERS: { value: InboxFilter; label: string; kinds: string[]; proof?: boolean }[] = [
  { value: "needs_action", label: "Needs action", kinds: ["proof_request", "proof_signoff", "timesheet_returned"] },
  { value: "mentions", label: "Mentions", kinds: ["mention", "proof_mention"] },
  { value: "assigned", label: "Assigned", kinds: ["task_assigned"] },
  { value: "updates", label: "Task updates", kinds: ["task_comment"] },
  {
    value: "proofs",
    label: "Proofs",
    kinds: ["proof_request", "proof_signoff", "proof_mention", "proof_comment", "proof_decision", "proof_version"],
    proof: true,
  },
  { value: "timesheets", label: "Timesheets", kinds: ["timesheet_returned", "timesheet_approved", "timesheet_reopened"] },
  { value: "budget", label: "Budget", kinds: ["budget_alert"] },
];

export function inboxFilter(value: string | undefined) {
  return INBOX_FILTERS.find((f) => f.value === value);
}

const ACTION = "bg-rose-100 text-rose-900";
const PROOF = "bg-sky-100 text-sky-900";

export function inboxTag(kind: string, summary: string): { label: string; tone: string } {
  switch (kind) {
    case "proof_request":
      return { label: "Review", tone: ACTION };
    case "proof_signoff":
      return { label: "Sign-off", tone: ACTION };
    case "timesheet_returned":
      return { label: "Returned", tone: ACTION };
    case "mention":
    case "proof_mention":
      return { label: "Mention", tone: "bg-blue-100 text-blue-900" };
    case "task_assigned":
      return { label: "Assigned", tone: "bg-emerald-100 text-emerald-900" };
    case "task_comment":
      return { label: "Update", tone: "bg-stone-100 text-stone-700" };
    case "proof_comment":
      return { label: "Comment", tone: PROOF };
    case "proof_version":
      return { label: "New version", tone: PROOF };
    case "proof_decision":
      return summary.startsWith("Approved")
        ? { label: "Approved", tone: "bg-emerald-100 text-emerald-900" }
        : { label: "Changes", tone: "bg-amber-100 text-amber-900" };
    case "timesheet_approved":
    case "timesheet_reopened":
      return { label: "Timesheet", tone: "bg-stone-100 text-stone-700" };
    case "budget_alert":
      return { label: "Budget", tone: "bg-amber-100 text-amber-900" };
    default:
      return { label: "Notice", tone: "bg-stone-100 text-stone-700" };
  }
}
