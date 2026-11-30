"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { inviteProofGuest, newProofGuestLink, revokeProofGuest } from "@/app/(app)/proofs/actions";

export type GuestRow = {
  id: string;
  name: string;
  email: string;
  company: string | null;
  approver: boolean;
  state: "active" | "expired" | "revoked";
  expires: string;
  lastSeen: string | null;
  decision: "approved" | "changes_requested" | null;
};

const DECISION = {
  approved: { label: "Approved", tone: "bg-emerald-100 text-emerald-900" },
  changes_requested: { label: "Changes requested", tone: "bg-amber-100 text-amber-900" },
};

export function ProofGuests({ proofId, guests, canManage }: { proofId: string; guests: GuestRow[]; canManage: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<{ name: string; url: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", company: "", approver: true });

  const run = (fn: () => Promise<{ error?: string; link?: string }>, name?: string, after?: () => void) =>
    start(async () => {
      setError(null);
      setCopied(false);
      const res = await fn();
      if (res.error) return setError(res.error);
      if (res.link && name) setLink({ name, url: res.link });
      after?.();
      router.refresh();
    });

  return (
    <div>
      {link && (
        <div className="mb-3 rounded-md border border-sky-200 bg-sky-50 p-3 text-xs text-sky-950">
          <p className="font-semibold">Private link for {link.name}</p>
          <p className="mt-0.5">Copy it and send it to them. It works for 30 days and can be turned off with Revoke. It won&apos;t be shown again.</p>
          <div className="mt-2 flex gap-2">
            <input readOnly value={link.url} onFocus={(e) => e.currentTarget.select()} aria-label="Guest link" className="input flex-1 py-1 text-xs" />
            <button
              type="button"
              onClick={() => navigator.clipboard.writeText(link.url).then(() => setCopied(true))}
              className="btn px-2.5 py-1 text-xs"
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      )}
      {guests.length === 0 ? (
        <p className="text-sm text-stone-500">No guests. Guests review from a private link without a Workhub account.</p>
      ) : (
        <ul className="divide-y divide-stone-100">
          {guests.map((g) => (
            <li key={g.id} className="py-2 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1 truncate font-medium text-stone-900">
                  {g.name}
                  {g.company && <span className="font-normal text-stone-500"> · {g.company}</span>}
                </span>
                <span className="text-xs text-stone-500">{g.approver ? "Reviewer & Approver" : "Reviewer"}</span>
                {g.approver && g.state === "active" && (
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${g.decision ? DECISION[g.decision].tone : "bg-stone-100 text-stone-600"}`}>
                    {g.decision ? DECISION[g.decision].label : "Pending"}
                  </span>
                )}
                {g.state !== "active" && (
                  <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs font-medium text-stone-600">{g.state === "revoked" ? "Revoked" : "Link expired"}</span>
                )}
              </div>
              <p className="text-xs text-stone-500">
                {g.email} · {g.lastSeen ? `last opened ${g.lastSeen}` : "not opened yet"}
                {g.state === "active" && ` · link works until ${g.expires}`}
              </p>
              {canManage && (
                <div className="mt-1 flex gap-3 text-xs">
                  <button type="button" disabled={pending} onClick={() => run(() => newProofGuestLink(proofId, g.id), g.name)} className="font-medium text-blue-700 hover:underline">
                    New link
                  </button>
                  {g.state === "active" && (
                    <button type="button" disabled={pending} onClick={() => run(() => revokeProofGuest(proofId, g.id))} className="text-stone-500 hover:text-red-700">
                      Revoke
                    </button>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {canManage && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            run(() => inviteProofGuest(proofId, form), form.name.trim(), () => setForm({ name: "", email: "", company: "", approver: true }));
          }}
          className="mt-3 grid gap-2 border-t border-stone-100 pt-3 sm:grid-cols-2"
        >
          <div>
            <label className="label" htmlFor="guest_name">Guest name</label>
            <input id="guest_name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required className="input w-full" />
          </div>
          <div>
            <label className="label" htmlFor="guest_email">Email</label>
            <input id="guest_email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required className="input w-full" />
          </div>
          <div>
            <label className="label" htmlFor="guest_company">Company</label>
            <input id="guest_company" value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} placeholder="Mission" className="input w-full" />
          </div>
          <div>
            <label className="label" htmlFor="guest_role">Role</label>
            <select id="guest_role" value={form.approver ? "approver" : "reviewer"} onChange={(e) => setForm({ ...form, approver: e.target.value === "approver" })} className="input w-full">
              <option value="approver">Reviewer & Approver</option>
              <option value="reviewer">Reviewer</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <button type="submit" disabled={pending} className="btn disabled:opacity-50">{pending ? "Adding…" : "Add guest and get link"}</button>
          </div>
        </form>
      )}
      {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
    </div>
  );
}
