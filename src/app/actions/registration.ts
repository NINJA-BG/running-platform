"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { friendlyError } from "@/lib/errors";

export type RegState = { error?: string };

export async function registerAction(_: RegState, form: FormData): Promise<RegState> {
  const eventId = String(form.get("event_id") ?? "");
  const distanceId = String(form.get("distance_id") ?? "");
  if (!distanceId) return { error: "เลือกระยะก่อน" };
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect(`/login?next=/events/${eventId}`);
  const { data, error } = await supabase.rpc("register_for_event", {
    p_event: eventId,
    p_distance: distanceId,
    p_bib: String(form.get("bib_name") ?? "").slice(0, 40),
    p_accept: form.get("accept") === "on",
  });
  if (error) return { error: friendlyError(error) };
  revalidatePath(`/events/${eventId}`);
  redirect(`/app/my-events?registered=${encodeURIComponent((data as { reg_no: string }).reg_no)}`);
}

export async function cancelRegistration(form: FormData) {
  const id = String(form.get("registration_id") ?? "");
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_registration", { p_registration: id });
  if (error) redirect(`/app/my-events?error=${encodeURIComponent(friendlyError(error))}`);
  revalidatePath("/app/my-events");
  redirect("/app/my-events?cancelled=1");
}
