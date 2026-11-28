import { requireUser } from "@/lib/auth";
import { kickScheduler } from "@/lib/scheduler";
import { RunnerNav, RunnerSideNav } from "@/components/runner-nav";

export default async function RunnerLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser("/app");
  kickScheduler();
  return (
    <div className="theme-runner flex min-h-app">
      <RunnerSideNav orgs={user.orgs} isAdmin={user.role === "admin"} />
      <div className="min-w-0 flex-1 pb-28 md:pb-10">{children}</div>
      <RunnerNav />
    </div>
  );
}
