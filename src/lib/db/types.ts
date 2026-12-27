// Document shapes stored in Firestore. Times are ISO-8601 UTC strings so they sort as text.

export type Role = "runner" | "admin";
export type UserDoc = { email: string; role: Role; status: "active" | "suspended"; created_at: string };

export type Profile = {
  user_id: string;
  username: string | null;
  display_name: string;
  gender: "male" | "female" | "other" | null;
  birth_date: string | null;
  avatar_url: string | null;
  bio: string | null;
  city: string | null;
  weight_kg: number | null;
  height_cm: number | null;
  is_public: boolean;
  show_on_leaderboard: boolean;
  trim_route: boolean;
  allow_follow: boolean;
  /** Opt-in: /api/widget/{username} serves weekly totals and the next run (no places, no routes). */
  widget_public?: boolean;
  updated_at: string;
};

export type Prefs = {
  event_open: boolean; due: boolean; invite: boolean; appointment: boolean; follow: boolean;
  goal: boolean; result: boolean; km_split: boolean; vibrate: boolean; quiet_hours: boolean;
  /** A note when new races appear in the Thai race calendar (on unless turned off). */
  race_new?: boolean;
};
export const DEFAULT_PREFS: Prefs = {
  event_open: true, due: true, invite: true, appointment: true, follow: true,
  goal: true, result: true, km_split: true, vibrate: true, quiet_hours: true, race_new: true,
};

export type OrgStatus = "pending" | "approved" | "suspended";
export type Organizer = {
  name: string; slug: string; description: string | null; contact_email: string | null;
  status: OrgStatus; reject_reason: string | null; created_by: string; created_at: string;
};
export type OrgMember = { organizer_id: string; user_id: string; member_role: "owner" | "staff"; created_at: string };

export type Category = { name: string; slug: string; sort: number };

export type EventStatus = "draft" | "pending_approval" | "published" | "registration_closed" | "ongoing" | "completed" | "archived";
export type Distance = { id: string; label: string; distance_m: number; max_participants: number | null; cutoff_seconds: number | null; sort: number };
export type EventDoc = {
  organizer_id: string;
  category_id: string | null;
  name: string;
  code: string;
  description: string | null;
  banner_url: string | null;
  event_type: "onsite" | "virtual";
  competition_type: "distance" | "race";
  status: EventStatus;
  start_at: string;
  end_at: string;
  reg_start_at: string;
  reg_end_at: string;
  location_name: string | null;
  location: { lat: number; lng: number } | null;
  max_participants: number | null;
  rules: string | null;
  reject_reason: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  distances: Distance[];
  reg_count: number;
  dist_counts: Record<string, number>;
  reg_seq: number;
  /** The organizer's own page this event was imported from: where to read more and register. */
  source_url?: string | null;
  reminded_24h?: boolean;
  reminded_30m?: boolean;
  reminded_start?: boolean;
};

export type LatLng = { lat: number; lng: number };
export type Checkpoint = { seq: number; name: string; lat: number; lng: number; radius_m: number };
export type RouteDoc = { event_id: string; distance_id: string; path: LatLng[]; checkpoints: Checkpoint[]; updated_at: string };

export type Registration = {
  event_id: string; distance_id: string; user_id: string; reg_no: string; bib_name: string | null;
  status: "registered" | "cancelled"; created_at: string; cancelled_at: string | null;
};

export type GroupRun = {
  owner_id: string; name: string; code: string; start_at: string; mode: "same_place" | "anywhere";
  target_m: number | null; meeting_point: string | null; reminded_24h: boolean; reminded_30m: boolean; reminded_start?: boolean; created_at: string;
  photo_url?: string | null;
};
export type GroupMember = { group_id: string; user_id: string; joined_at: string };

export type SessionStatus = "active" | "paused" | "finished" | "abandoned";
export type StoredPoint = { s: number; t: number; la: number; lo: number; a: number | null; g: number; v: boolean; r: string | null; e?: number; h?: number };
export type RunSession = {
  user_id: string;
  registration_id: string | null;
  event_id: string | null;
  distance_id: string | null;
  group_id: string | null;
  sport: string;
  run_type: string | null;
  status: SessionStatus;
  started_at: string;
  finished_at: string | null;
  distance_m: number;
  moving_seconds: number;
  elapsed_seconds: number;
  valid_points: number;
  total_points: number;
  last_seq: number;
  max_gap_seconds: number;
  flags: string[];
  last_valid: { g: number; t: number; la: number; lo: number } | null;
  last_valid_t: number | null;
  chunk_no: number;
  chunk_len: number;
  path: LatLng[] | null;
  splits: number[];
  appointment_id?: string | null;
  split_rows?: { km: number; s: number; pace: number; elev: number | null; hr: number | null }[];
  avg_hr?: number | null;
  max_hr?: number | null;
  elev_gain?: number | null;
  checkpoints_passed: number[];
  feel: number | null;
  note: string | null;
  client_info: string | null;
  created_at: string;
};

export type ResultStatus = "pending" | "verified" | "rejected";
export type RaceResult = {
  registration_id: string; event_id: string; distance_id: string; user_id: string; best_session_id: string | null;
  distance_m: number; elapsed_seconds: number | null; avg_pace_s: number | null; completed: boolean;
  status: ResultStatus; flags: string[]; reject_reason: string | null; verified_by: string | null; verified_at: string | null; updated_at: string;
};

export type RunPhoto = { session_id: string; user_id: string; path: string; url: string; created_at: string };
export type Follow = { follower_id: string; followee_id: string; created_at: string };
export type Appointment = {
  owner_id: string; title: string; start_at: string; target_m: number | null; location: string | null;
  visibility: "friends" | "public" | "crew"; group_id: string | null; reminded_24h: boolean; reminded_30m: boolean; reminded_start?: boolean; created_at: string;
  // Repeating appointments: every occurrence is its own document sharing a series id.
  series_id?: string | null; repeat?: Repeat | null; occurrence?: number; occurrences?: number;
  // Run schedule details for this day.
  run_type?: string | null; target_pace?: number | null;
  crew_id?: string | null;
};
export type Repeat = "daily" | "weekly" | "monthly";
export type Invite = { appointment_id: string; user_id: string; owner_id: string; status: "invited" | "accepted" | "declined"; created_at: string };

export type NotifType = "event_open" | "due" | "invite" | "appointment" | "follow" | "goal" | "result" | "system" | "race_new";
export type NotificationDoc = {
  user_id: string; type: NotifType; title: string; body: string | null; link: string | null;
  data: Record<string, unknown>; read_at: string | null; pushed_at: string | null; created_at: string;
};
export type PushToken = { user_id: string; token: string; user_agent: string | null; created_at: string };

export const ACHIEVEMENTS = [
  { code: "first_run", name: "ก้าวแรก", description: "วิ่งครบ 1 กม. ครั้งแรก", short_label: "1K" },
  { code: "run_10k", name: "วิ่งครบ 10 กม.", description: "วิ่ง 10 กม. ในครั้งเดียว", short_label: "10K" },
  { code: "run_half", name: "ฮาล์ฟมาราธอน", description: "วิ่ง 21.1 กม. ในครั้งเดียว", short_label: "21K" },
  { code: "total_100k", name: "สะสม 100 กม.", description: "ระยะวิ่งรวมครบ 100 กม.", short_label: "100" },
  { code: "total_500k", name: "สะสม 500 กม.", description: "ระยะวิ่งรวมครบ 500 กม.", short_label: "500" },
  { code: "early_bird", name: "นักวิ่งเช้า", description: "เริ่มวิ่งก่อน 6 โมงเช้าครบ 10 ครั้ง", short_label: "5AM" },
  { code: "finisher", name: "Finisher", description: "จบงานแข่งที่ผลผ่านการตรวจครั้งแรก", short_label: "FIN" },
] as const;

export const DEFAULT_CATEGORIES = [
  { name: "Fun Run", slug: "fun-run", sort: 1 },
  { name: "มินิมาราธอน", slug: "mini-marathon", sort: 2 },
  { name: "ฮาล์ฟมาราธอน", slug: "half-marathon", sort: 3 },
  { name: "มาราธอน", slug: "marathon", sort: 4 },
  { name: "เทรล", slug: "trail", sort: 5 },
  { name: "การกุศล", slug: "charity", sort: 6 },
];

export const VISIBLE_STATUSES: EventStatus[] = ["published", "registration_closed", "ongoing", "completed", "archived"];
export const ACTIVE_STATUSES: EventStatus[] = ["published", "registration_closed", "ongoing"];

export type PhotoTag = { user_id: string; x: number; y: number };
export type GroupPhoto = { group_id: string; url: string; path: string; tags: PhotoTag[]; tagged: string[]; by: string; created_at: string };

// A running crew ("แก๊ง"): a standing group that posts run days for its members to join.
export type Crew = {
  name: string; description: string | null; photo_url: string | null; owner_id: string; code: string;
  join_mode: "open" | "approval"; members: number; created_at: string;
  /** public: listed for everyone to find; private: only people with an invite link can see or join. */
  visibility?: "public" | "private";
};
export type CrewRole = "owner" | "admin" | "member";
export type CrewMember = { crew_id: string; user_id: string; role: CrewRole; status: "active" | "pending"; joined_at: string };
