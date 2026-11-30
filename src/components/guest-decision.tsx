"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

type Decide = (decision: "approved" | "changes_requested") => Promise<{ error?: string }>;

export function GuestDecision({ decide, current }: { decide: Decide; current: "approved" | "changes_requested" | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const click = (d: "approved" | "changes_requested") =>
    start(async () => {
      setError(null);
      const res = await decide(d);
      if (res.error) setError(res.error);
      else router.refresh();
    });
  return (
    <div>
      {current && (
        <p className="mb-2 text-sm text-stone-700">
          You chose <span className="font-semibold">{current === "approved" ? "Approve" : "Request changes"}</span> on this version. You can change it.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {current !== "approved" && (
          <button type="button" disabled={pending} onClick={() => click("approved")} className="rounded-md bg-emerald-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50">
            Approve
          </button>
        )}
        {current !== "changes_requested" && (
          <button type="button" disabled={pending} onClick={() => click("changes_requested")} className="rounded-md bg-amber-500 px-3 py-1.5 text-sm font-medium text-white hover:bg-amber-600 disabled:opacity-50">
            Request changes
          </button>
        )}
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
    </div>
  );
}
