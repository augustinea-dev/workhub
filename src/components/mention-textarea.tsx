"use client";

import { useId, useRef, useState } from "react";
import type { MentionPerson, MentionTeam } from "@/components/mention-composer";

type Option = { kind: "person"; id: string; name: string; email: string } | ({ kind: "team" } & MentionTeam);

export type MentionValue = { text: string; mentions: string[] };

function activeQuery(text: string, caret: number): { start: number; query: string } | null {
  const m = /(^|\s)@([^\s@]{0,40})$/.exec(text.slice(0, caret));
  return m ? { start: caret - m[2].length - 1, query: m[2].toLowerCase() } : null;
}

export function mentionedIds(text: string, picked: Option[]): string[] {
  return [...new Set(picked.filter((p) => text.includes(`@${p.name}`)).flatMap((p) => (p.kind === "team" ? p.memberIds : [p.id])))];
}

export function MentionTextarea({
  id,
  value,
  onChange,
  people,
  teams = [],
  rows = 3,
  placeholder,
  label,
  autoFocus,
  onKeyDown,
  className = "input w-full",
}: {
  id?: string;
  value: MentionValue;
  onChange: (v: MentionValue) => void;
  people: MentionPerson[];
  teams?: MentionTeam[];
  rows?: number;
  placeholder?: string;
  label: string;
  autoFocus?: boolean;
  onKeyDown?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  className?: string;
}) {
  const listId = useId();
  const ref = useRef<HTMLTextAreaElement>(null);
  const [picked, setPicked] = useState<Option[]>([]);
  const [query, setQuery] = useState<{ start: number; query: string } | null>(null);
  const [active, setActive] = useState(0);

  const options: Option[] = [...teams.map((t) => ({ kind: "team" as const, ...t })), ...people.map((p) => ({ kind: "person" as const, ...p }))];
  const matches = query
    ? options
        .filter((o) => {
          const q = query.query;
          return !q || o.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(q)) || (o.kind === "person" && o.email.toLowerCase().startsWith(q));
        })
        .slice(0, 6)
    : [];
  const open = matches.length > 0;

  const emit = (text: string, list = picked) => onChange({ text, mentions: mentionedIds(text, list) });

  function pick(p: Option) {
    const el = ref.current;
    if (!el || !query) return;
    const caret = el.selectionStart;
    const insert = `@${p.name} `;
    const next = value.text.slice(0, query.start) + insert + value.text.slice(caret);
    const pos = query.start + insert.length;
    const list = picked.some((x) => x.kind === p.kind && x.id === p.id) ? picked : [...picked, p];
    setPicked(list);
    setQuery(null);
    emit(next, list);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(pos, pos);
    });
  }

  return (
    <div className="relative">
      <textarea
        ref={ref}
        id={id}
        rows={rows}
        value={value.text}
        autoFocus={autoFocus}
        placeholder={placeholder}
        aria-label={label}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        className={className}
        onChange={(e) => {
          setQuery(activeQuery(e.target.value, e.target.selectionStart));
          setActive(0);
          emit(e.target.value);
        }}
        onSelect={(e) => setQuery(activeQuery(e.currentTarget.value, e.currentTarget.selectionStart))}
        onBlur={() => setQuery(null)}
        onKeyDown={(e) => {
          if (open) {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              return setActive((i) => (i + 1) % matches.length);
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              return setActive((i) => (i - 1 + matches.length) % matches.length);
            }
            if (e.key === "Enter" || e.key === "Tab") {
              e.preventDefault();
              return pick(matches[active]);
            }
            if (e.key === "Escape") {
              e.preventDefault();
              return setQuery(null);
            }
          }
          onKeyDown?.(e);
        }}
      />
      {open && (
        <ul
          id={listId}
          role="listbox"
          aria-label="People to mention"
          className="absolute left-0 right-0 top-full z-30 mt-1 max-w-sm overflow-hidden rounded-lg border border-stone-200 bg-white py-1 shadow-lg"
        >
          {matches.map((p, i) => (
            <li
              key={`${p.kind}-${p.id}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(p);
              }}
              onMouseEnter={() => setActive(i)}
              className={`cursor-pointer px-3 py-2 ${i === active ? "bg-stone-100" : ""}`}
            >
              <p className="text-sm font-medium text-stone-900">{p.name}</p>
              {(p.kind === "team" || p.email) && (
                <p className="text-xs text-stone-500">
                  {p.kind === "team" ? `Team · ${p.memberIds.length} ${p.memberIds.length === 1 ? "person" : "people"}` : p.email}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
