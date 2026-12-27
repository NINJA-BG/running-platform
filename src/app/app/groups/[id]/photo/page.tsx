import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getGroup, groupSummary, isGroupMember, routesFor } from "@/lib/db";
import { PageHead } from "@/components/page-head";
import { PhotoTagger } from "./photo-tagger";

export const metadata = { title: "รูปกลุ่ม" };

export default async function GroupPhotoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser(`/app/groups/${id}/photo`);
  const g = await getGroup(id);
  if (!g) notFound();
  if (!(await isGroupMember(user.id, id))) redirect(`/g/${g.code}`);
  const members = await groupSummary(id);
  const routes = await routesFor({ id: user.id, role: user.role }, members.filter((m) => m.session_id).map((m) => ({ user_id: m.user_id, name: m.display_name, session_id: m.session_id! })));
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-3 pb-10">
      <PageHead title="รูปกลุ่ม + ผลวิ่ง" back={`/app/groups/${id}`} />
      <PhotoTagger
        groupId={id} groupName={g.name} startAt={g.start_at} routes={routes} meId={user.id}
        members={members.map((m) => ({ id: m.user_id, name: m.display_name, avatar: m.avatar_url, distanceM: Number(m.distance_m), seconds: m.moving_seconds, finished: m.finished }))}
      />
    </main>
  );
}
