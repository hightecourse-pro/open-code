"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getProfile } from "@/lib/auth";
import { cleanSystemInput } from "@/lib/member-systems";
import { siteThumbs } from "@/lib/site-thumbs";

export interface MemberSystemValues {
  url: string;
  description: string;
  client: string;
}

export type MemberSystemState = {
  error?: string;
  /** Echo of the form's nonce on success - the row that sent it knows its save landed. */
  ok?: string;
  values?: MemberSystemValues;
};

/** The pages that list her systems: her profile, and the project page she edited from (if any). */
function refresh(formData: FormData | string) {
  const p = typeof formData === "string" ? formData : String(formData.get("path") ?? "");
  revalidatePath("/profile");
  if (/^\/projects\/[0-9a-f-]{36}$/i.test(p)) revalidatePath(p);
}

function read(formData: FormData): MemberSystemValues {
  return {
    url: String(formData.get("url") ?? ""),
    description: String(formData.get("description") ?? ""),
    client: String(formData.get("client") ?? ""),
  };
}

/**
 * המערכות שבניתי (the owner, 30/12): she adds a system she built - a link, a
 * short description and who the client was. No cap on the count. Her own row
 * only (RLS says the same).
 */
export async function addMemberSystem(_prev: MemberSystemState, formData: FormData): Promise<MemberSystemState> {
  const profile = await getProfile();
  if (!profile) redirect("/login");
  const values = read(formData);
  const cleaned = cleanSystemInput(values);
  if (!cleaned.ok) return { error: cleaned.error, values };

  const supabase = await createClient();
  const { data: last } = await supabase
    .from("member_systems")
    .select("sort_order")
    .eq("profile_id", profile.id)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { error } = await supabase
    .from("member_systems")
    .insert({ profile_id: profile.id, ...cleaned.value, sort_order: (last?.sort_order ?? 0) + 1 });
  if (error) return { error: "השמירה נכשלה. נסי שוב.", values };
  void siteThumbs([cleaned.value.url]).catch(() => {}); // the profile card's screenshot tile bakes in the background
  refresh(formData);
  return { ok: String(formData.get("nonce") ?? "1") };
}

/** Edit one of her systems in place. */
export async function updateMemberSystem(id: string, _prev: MemberSystemState, formData: FormData): Promise<MemberSystemState> {
  const profile = await getProfile();
  if (!profile) redirect("/login");
  const values = read(formData);
  const cleaned = cleanSystemInput(values);
  if (!cleaned.ok) return { error: cleaned.error, values };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("member_systems")
    .update(cleaned.value)
    .eq("id", id)
    .eq("profile_id", profile.id)
    .select("id")
    .maybeSingle();
  if (error || !data) return { error: "השמירה נכשלה. נסי שוב.", values };
  void siteThumbs([cleaned.value.url]).catch(() => {});
  refresh(formData);
  return { ok: String(formData.get("nonce") ?? "1") };
}

/** Remove one of her systems. Applications she already sent keep their copy. */
export async function deleteMemberSystem(id: string, path: string): Promise<void> {
  const profile = await getProfile();
  if (!profile) redirect("/login");
  const supabase = await createClient();
  await supabase.from("member_systems").delete().eq("id", id).eq("profile_id", profile.id);
  refresh(path);
}
