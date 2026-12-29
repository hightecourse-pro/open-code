"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSiteUrl } from "@/lib/site";
import { PARTNER_SLUG_RE, partnerLink } from "@/lib/business-leads";

export interface PartnerFormState {
  ok?: string;
  error?: string;
  /** the link just made, for the copy button */
  link?: string;
  /** what she typed, handed back on an error - the fields reset after an action */
  values?: { name: string; slug: string; note: string };
}

const PATH = "/admin/business-partners";
function revalidate() {
  revalidatePath(PATH);
  revalidatePath("/admin/business-leads");
}
const clean = (v: unknown, max: number) => String(v ?? "").trim().replace(/\s+/g, " ").slice(0, max);

/**
 * A new link (the owner, 29/12: ״שנייצר לינק לכל שת״פ״): a name the team reads,
 * a slug that rides on the link. The slug is the only thing a partner ever
 * sees, so it is latin, lower-case and fixed once published.
 */
export async function createBusinessPartner(_prev: PartnerFormState, formData: FormData): Promise<PartnerFormState> {
  const viewer = await requireRole("admin");
  const name = clean(formData.get("name"), 80);
  const slug = String(formData.get("slug") ?? "").trim().toLowerCase();
  const note = clean(formData.get("note"), 400);
  const values = { name, slug, note };
  if (name.length < 2) return { error: "איך קוראים לשת״פ? שם של שתי אותיות לפחות.", values };
  if (!PARTNER_SLUG_RE.test(slug)) return { error: "הקוד שבלינק: אותיות לטיניות קטנות, ספרות ומקפים בלבד, 2 עד 40 תווים (למשל: faingold, whatsapp-nashim).", values };
  const admin = createAdminClient();
  const { data: taken } = await admin.from("business_partners").select("id, name").eq("slug", slug).maybeSingle();
  if (taken) return { error: `הקוד ${slug} כבר תפוס (${taken.name}). בחרי קוד אחר.`, values };
  const { error } = await admin.from("business_partners").insert({ slug, name, note, created_by: viewer.id });
  if (error) return { error: "לא הצלחנו לשמור. נסי שוב בעוד רגע.", values };
  revalidate();
  return { ok: `הלינק של ${name} מוכן.`, link: partnerLink(getSiteUrl(), slug) };
}

/** The name and the note may change; the slug is what was published - it stays. */
export async function updateBusinessPartner(id: string, formData: FormData): Promise<void> {
  await requireRole("admin");
  const name = clean(formData.get("name"), 80);
  const note = clean(formData.get("note"), 400);
  if (name.length < 2) redirect(`${PATH}?edit=${id}&error=name`);
  await createAdminClient().from("business_partners").update({ name, note }).eq("id", id);
  revalidate();
  redirect(`${PATH}?saved=1`);
}

/** The one a lead without a parameter is credited to - exactly one at a time. */
export async function setDefaultBusinessPartner(id: string): Promise<void> {
  await requireRole("admin");
  const admin = createAdminClient();
  await admin.from("business_partners").update({ is_default: false }).eq("is_default", true).neq("id", id);
  await admin.from("business_partners").update({ is_default: true, is_active: true }).eq("id", id);
  revalidate();
}

/** A partnership that ended: greyed in the list, its leads and count kept, the link still answers. */
export async function setBusinessPartnerActive(id: string, active: boolean): Promise<void> {
  await requireRole("admin");
  const admin = createAdminClient();
  if (!active) {
    const { data } = await admin.from("business_partners").select("is_default").eq("id", id).maybeSingle();
    if (data?.is_default) redirect(`${PATH}?error=default`);
  }
  await admin.from("business_partners").update({ is_active: active }).eq("id", id);
  revalidate();
}

/** Only a link nobody came through - a lead keeps its partner, so a partner with leads stays. */
export async function deleteBusinessPartner(id: string): Promise<void> {
  await requireRole("admin");
  const admin = createAdminClient();
  const [{ data: row }, { count }] = await Promise.all([
    admin.from("business_partners").select("is_default").eq("id", id).maybeSingle(),
    admin.from("business_leads").select("id", { count: "exact", head: true }).eq("partner_id", id),
  ]);
  if (row?.is_default) redirect(`${PATH}?error=default`);
  if ((count ?? 0) > 0) redirect(`${PATH}?error=has_leads`);
  await admin.from("business_partners").delete().eq("id", id);
  revalidate();
  redirect(`${PATH}?deleted=1`);
}
