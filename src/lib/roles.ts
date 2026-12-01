import type { UserRole } from "@/lib/types";

export const ROLES: { value: UserRole; label: string }[] = [
  { value: "admin", label: "Admin" },
  { value: "pm", label: "PM/Finance" },
  { value: "cp", label: "CP" },
  { value: "member", label: "User" },
];

export function roleLabel(role: UserRole): string {
  return ROLES.find((r) => r.value === role)?.label ?? "User";
}

export function canManageWork(role: UserRole): boolean {
  return role === "admin" || role === "pm";
}

export function canEditTasks(role: UserRole): boolean {
  return role === "admin" || role === "pm" || role === "cp";
}
