import { requireUser } from "@/lib/auth";
import { PageHead } from "@/components/page-head";
import { ProfileForm } from "../profile-form";
import { AvatarPicker } from "../avatar";

export const metadata = { title: "แก้ไขโปรไฟล์" };

export default async function EditProfile() {
  const user = await requireUser("/app/me/profile");
  const p = user.profile;
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 pb-8">
      <PageHead title="แก้ไขโปรไฟล์" back="/app/me" />
      <div className="flex flex-col items-center gap-2 px-5">
        <AvatarPicker url={p.avatar_url} name={p.display_name} />
        <p className="text-xs text-muted">แตะรูปเพื่อเปลี่ยน</p>
      </div>
      <div className="mx-5 rounded-2xl border border-line bg-card p-4"><ProfileForm p={p} /></div>
    </main>
  );
}
