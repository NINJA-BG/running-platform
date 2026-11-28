import { withActor } from "@/lib/api";
import { syncUser } from "@/lib/strava";

export async function POST() {
  return withActor((actor) => syncUser(actor));
}
