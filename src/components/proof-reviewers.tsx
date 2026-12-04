"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addProofReviewer, removeProofReviewer, setProofDecisionRule, setProofReviewerFocus, setProofReviewerRole, setProofSignoff } from "@/app/(app)/proofs/actions";
import { FOCUS_CATEGORIES, categoryInfo, type CommentCategory } from "@/lib/proofing";

export type ReviewerRow = {
  id: string;
  profileId: string;
  name: string;
  approver: boolean;
  focus: CommentCategory | null;
  decision: "approved" | "changes_requested" | null;
};

const DECISION = {
  approved: { label: "Approved", tone: "bg-emerald-100 text-emerald-900" },
  changes_requested: { label: "Changes requested", tone: "bg-amber-100 text-amber-900" },
};

export function ProofReviewers({
  proofId,
  reviewers,
  people,
  rule,
  canManage,
  needsSignoff,
}: {
  proofId: string;
  reviewers: ReviewerRow[];
  people: { id: string; name: string; onProject: boolean }[];
  rule: "all" | "any";
  canManage: boolean;
  needsSignoff: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [who, setWho] = useState("");
  const [approver, setApprover] = useState(true);

  const run = (fn: () => Promise<{ error?: string }>, after?: () => void) =>
    start(async () => {
      setError(null);
      const res = await fn();
      if (res.error) return setError(res.error);
      after?.();
      router.refresh();
    });

  const approvers = reviewers.filter((r) => r.approver);
  const done = approvers.filter((r) => r.decision === "approved").length;
  const choices = people.filter((p) => !reviewers.some((r) => r.profileId === p.id));
  const onProject = choices.filter((p) => p.onProject);
  const others = choices.filter((p) => !p.onProject);

  return (
    <div>
      {approvers.length > 0 && (
        <p className="mb-2 text-xs text-stone-600">
          Approved by {done} of {approvers.length} approver{approvers.length === 1 ? "" : "s"} ·{" "}
          {rule === "all" ? "everyone must approve" : "one approval is enough"}
          {needsSignoff && " · then final sign-off"}
        </p>
      )}
      {reviewers.length === 0 ? (
        <p className="text-sm text-stone-500">No reviewers yet. Without approvers, Admins, PMs and the project owner decide.</p>
      ) : (
        <ul className="divide-y divide-stone-100">
          {reviewers.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate font-medium text-stone-900">{r.name}</span>
              {canManage ? (
                <select
                  aria-label={`Role for ${r.name}`}
                  value={r.approver ? "approver" : "reviewer"}
                  disabled={pending}
                  onChange={(e) => run(() => setProofReviewerRole(proofId, r.id, e.target.value === "approver"))}
                  className="input py-1 text-xs"
                >
                  <option value="reviewer">Reviewer</option>
                  <option value="approver">Reviewer & Approver</option>
                </select>
              ) : (
                <span className="text-xs text-stone-500">{r.approver ? "Reviewer & Approver" : "Reviewer"}</span>
              )}
              {canManage ? (
                <select
                  aria-label={`Focus for ${r.name}`}
                  value={r.focus ?? ""}
                  disabled={pending}
                  onChange={(e) => run(() => setProofReviewerFocus(proofId, r.id, e.target.value))}
                  className="input py-1 text-xs"
                >
                  <option value="">Any focus</option>
                  {FOCUS_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </select>
              ) : (
                r.focus && (
                  <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${categoryInfo(r.focus).tone}`}>{categoryInfo(r.focus).label}</span>
                )
              )}
              {r.approver && (
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${r.decision ? DECISION[r.decision].tone : "bg-stone-100 text-stone-600"}`}>
                  {r.decision ? DECISION[r.decision].label : "Pending"}
                </span>
              )}
              {canManage && (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => run(() => removeProofReviewer(proofId, r.id))}
                  aria-label={`Remove ${r.name}`}
                  className="text-xs text-stone-500 hover:text-red-700"
                >
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {canManage && (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run(() => addProofReviewer(proofId, who, approver), () => setWho(""));
            }}
            className="mt-3 flex flex-wrap items-end gap-2 border-t border-stone-100 pt-3"
          >
            <div className="min-w-40 flex-1">
              <label className="label" htmlFor="reviewer_person">Add a reviewer</label>
              <select id="reviewer_person" value={who} onChange={(e) => setWho(e.target.value)} className="input w-full">
                <option value="">Pick someone</option>
                {onProject.length > 0 && (
                  <optgroup label="On this project">
                    {onProject.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </optgroup>
                )}
                {others.length > 0 && (
                  <optgroup label="Everyone else">
                    {others.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="reviewer_role">Role</label>
              <select id="reviewer_role" value={approver ? "approver" : "reviewer"} onChange={(e) => setApprover(e.target.value === "approver")} className="input">
                <option value="approver">Reviewer & Approver</option>
                <option value="reviewer">Reviewer</option>
              </select>
            </div>
            <button type="submit" disabled={pending || !who} className="btn disabled:opacity-50">Add</button>
          </form>
          <fieldset className="mt-3 text-xs text-stone-700">
            <legend className="label">Decision rule</legend>
            <label className="mr-4 inline-flex items-center gap-1.5">
              <input type="radio" name="rule" checked={rule === "all"} disabled={pending} onChange={() => run(() => setProofDecisionRule(proofId, "all"))} />
              Every approver must approve
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input type="radio" name="rule" checked={rule === "any"} disabled={pending} onChange={() => run(() => setProofDecisionRule(proofId, "any"))} />
              One approval is enough
            </label>
          </fieldset>
          <label className="mt-3 flex items-start gap-2 text-xs text-stone-700">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={needsSignoff}
              disabled={pending}
              onChange={(e) => run(() => setProofSignoff(proofId, e.target.checked))}
            />
            <span>
              <span className="font-medium">Needs final sign-off</span> from an Admin or the project owner. Approvers&apos; approval makes it
              Ready for sign-off.
            </span>
          </label>
        </>
      )}
      {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
    </div>
  );
}
