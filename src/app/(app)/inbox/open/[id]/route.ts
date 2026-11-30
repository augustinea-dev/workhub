import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { proofingOn } from "@/lib/proofing";
import { requireProfile } from "@/lib/session";

// Opening a notification marks it read, then goes to the task or timesheet it's about.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const me = await requireProfile();
  const supabase = await createClient();
  const { data } = await supabase
    .from("notification_events")
    .update({ read_at: new Date().toISOString() })
    .eq("id", id)
    .select("task_id, project_id, proof_id, timesheet:timesheets(week_start)")
    .maybeSingle();
  const sheet = data?.timesheet as { week_start: string } | { week_start: string }[] | null | undefined;
  const week = Array.isArray(sheet) ? sheet[0]?.week_start : sheet?.week_start;
  const target = data?.proof_id && proofingOn(me.role)
    ? `/proofs/${data.proof_id}`
    : data?.task_id
    ? `/tasks/${data.task_id}`
    : week
      ? `/time?week=${week}`
      : data?.project_id
        ? `/projects/${data.project_id}`
        : "/inbox";
  return NextResponse.redirect(new URL(target, request.nextUrl.origin), { status: 303 });
}
