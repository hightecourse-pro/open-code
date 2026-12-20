"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { LEAD_STATUSES } from "@/lib/business-leads";
import type { BusinessLeadStatus } from "@/types/database";

function revalidateLead(id: string) {
  revalidatePath("/admin/business-leads");
  revalidatePath(`/admin/business-leads/${id}`);
}

/** Move a lead along the pipeline (the owner, 18/12: ״עם סטאטוס טיפול כמובן״). */
export async function setBusinessLeadStatus(id: string, status: BusinessLeadStatus): Promise<void> {
  const viewer = await requireRole("admin");
  if (!LEAD_STATUSES.includes(status)) return;
  await createAdminClient()
    .from("business_leads")
    .update({ status, status_changed_at: new Date().toISOString(), handled_by: viewer.id })
    .eq("id", id);
  revalidateLead(id);
}

/** The team's note on the lead - what was said, what was promised. */
export async function saveBusinessLeadNote(id: string, formData: FormData): Promise<void> {
  await requireRole("admin");
  const admin_note = String(formData.get("admin_note") ?? "").trim().slice(0, 4000);
  await createAdminClient().from("business_leads").update({ admin_note }).eq("id", id);
  revalidateLead(id);
  redirect(`/admin/business-leads/${id}?saved=1`);
}

/** Delete a lead (a test, a duplicate). The arena project, if one was opened, stays. */
export async function deleteBusinessLead(id: string): Promise<void> {
  await requireRole("admin");
  await createAdminClient().from("business_leads").delete().eq("id", id);
  revalidatePath("/admin/business-leads");
  redirect("/admin/business-leads?deleted=1");
}
