import { requireUser } from "@/lib/auth";
import { PageHead } from "@/components/page-head";
import { StravaCard } from "../strava-card";
import { getLink } from "@/lib/strava";
import { stravaConfigured } from "@/lib/config";

export const metadata = { title: "เชื่อมต่อแอปและนาฬิกา" };

export default async function Connections({ searchParams }: { searchParams: Promise<{ strava?: string }> }) {
  const sp = await searchParams;
  const user = await requireUser("/app/me/connections");
  const strava = await getLink(user.id);
  return (
    <main className="mx-auto flex max-w-xl flex-col gap-4 pb-8">
      <PageHead title="เชื่อมต่อแอปและนาฬิกา" back="/app/me" />
      <div className="flex flex-col gap-3 px-5">
        <StravaCard configured={stravaConfigured()} link={strava ? { name: strava.athlete_name, lastSync: strava.last_sync_at } : null} status={sp.strava ?? null} limited={process.env.STRAVA_OPEN !== "1"} />
        <p className="text-xs text-muted">นาฬิกาที่ส่งเข้า Strava (Garmin, COROS, Huawei ฯลฯ) จะเข้ามาใน Wing เอง หรือนำเข้าไฟล์ .fit .gpx .tcx ได้ที่หน้าประวัติ</p>
      </div>
    </main>
  );
}
