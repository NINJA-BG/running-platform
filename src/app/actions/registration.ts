"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { friendlyError } from "@/lib/errors";
import { cancelRegistration as cancelReg, registerForEvent } from "@/lib/db";
import { me } from "./_util";

export type RegState = { error?: string };

export async function registerAction(_: RegState, form: FormData): Promise<RegState> {
  const eventId = String(form.get("event_id") ?? "");
  const distanceId = String(form.get("distance_id") ?? "");
  if (!distanceId) return { error: "เลือกระยะก่อน" };
  const { actor } = await me(`/events/${eventId}`);
  let regNo = "";
  try {
    regNo = (await registerForEvent(actor, eventId, distanceId, String(form.get("bib_name") ?? ""), form.get("accept") === "on")).reg_no;
  } catch (e) {
    return { error: friendlyError(e) };
  }
  revalidatePath(`/events/${eventId}`);
  redirect(`/app/my-events?registered=${encodeURIComponent(regNo)}`);
}

export async function cancelRegistration(form: FormData) {
  const { actor } = await me("/app/my-events");
  try {
    await cancelReg(actor, String(form.get("registration_id") ?? ""));
  } catch (e) {
    redirect(`/app/my-events?error=${encodeURIComponent(friendlyError(e))}`);
  }
  revalidatePath("/app/my-events");
  redirect("/app/my-events?cancelled=1");
}
