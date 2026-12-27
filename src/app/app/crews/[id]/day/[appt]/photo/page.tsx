import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { dayResults, getCrew, routesFor } from "@/lib/db";
import { PageHead } from "@/components/page-head";
import { PhotoTagger } from "@/app/app/groups/[id]/photo/photo-tagger";

export const metadata = { title: "รูปหมู่ + ผลวิ่ง" };

export default async function DayPhoto({ params }: { params: Promise<{ id: string; appt: string }> }) {
  const { id, appt } = await params;
  const user = await requireUser(`/app/crews/${id}/day/${appt}/photo`);
  const [crew, r] = await Promise.all([getCrew(id), dayResults(appt)]);
  if (!crew || !r || r.day.crew_id !== id) notFound();
  if (!r.rows.some((x) => x.user_id === user.id)) redirect(`/app/crews/${id}/day/${appt}`);
  const members = r.rows.filter((x) => x.signedUp).map((x) => ({
    id: x.user_id, name: x.profile?.display_name ?? "นักวิ่ง", avatar: x.profile?.avatar_url ?? null,
    distanceM: x.session?.distance_m ?? 0, seconds: x.session?.seconds ?? 0, finished: Boolean(x.session),
  }));
  const routes = await routesFor({ id: user.id, role: user.role }, r.rows.filter((x) => x.session).map((x) => ({ user_id: x.user_id, name: x.profile?.display_name ?? "นักวิ่ง", session_id: x.session!.id })));
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-3 pb-10">
      <PageHead title="รูปหมู่ + ผลวิ่ง" back={`/app/crews/${id}/day/${appt}`} />
      <PhotoTagger routes={routes} meId={user.id} logoUrl={crew.photo_url} groupId={appt} groupName={`${crew.name} · ${r.day.title}`} startAt={r.day.start_at} members={members}
        uploadUrl={`/api/days/${appt}/photos`} doneUrl={`/app/crews/${id}/day/${appt}?photo=1#photos`} />
    </main>
  );
}
