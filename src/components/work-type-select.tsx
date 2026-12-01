"use client";

import { useEffect, useState } from "react";
import type { WorkType } from "@/lib/types";

export function WorkTypeSelect({
  id,
  types,
  defaultValue,
  required = false,
  templateSelectId,
  templateTypes,
}: {
  id: string;
  types: WorkType[];
  defaultValue?: string | null;
  required?: boolean;
  templateSelectId?: string;
  templateTypes?: Record<string, string>;
}) {
  const [value, setValue] = useState(defaultValue ?? "");

  useEffect(() => {
    if (!templateSelectId || !templateTypes) return;
    const el = document.getElementById(templateSelectId) as HTMLSelectElement | null;
    if (!el) return;
    const onChange = () => {
      const fromTemplate = templateTypes[el.value];
      if (fromTemplate) setValue((v) => v || fromTemplate);
    };
    el.addEventListener("change", onChange);
    return () => el.removeEventListener("change", onChange);
  }, [templateSelectId, templateTypes]);

  const shown = types.filter((t) => t.active || t.id === defaultValue);
  return (
    <select id={id} name="work_type_id" required={required} value={value} onChange={(e) => setValue(e.target.value)} className="input w-full">
      <option value="" disabled={required}>{required ? "Pick a project type" : "None"}</option>
      {shown.map((t) => (
        <option key={t.id} value={t.id}>
          {t.name}
          {t.active ? "" : " (retired)"}
        </option>
      ))}
    </select>
  );
}
