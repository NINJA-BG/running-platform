// One line-icon set for the whole app: 24×24, 2px round strokes, currentColor.
import type { ReactNode } from "react";

function I({ size = 20, className, children, fill }: { size?: number; className?: string; children: ReactNode; fill?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      {children}
    </svg>
  );
}
type P = { size?: number; className?: string };

export const PinIcon = (p: P) => <I {...p}><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.4" /></I>;
export const CalendarDayIcon = (p: P) => <I {...p}><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 9.5h17M8 3v4M16 3v4" /><rect x="7.5" y="12.5" width="4" height="4" rx="1" /></I>;
export const RepeatIcon = (p: P) => <I {...p}><path d="M4 11V9.5A3.5 3.5 0 0 1 7.5 6H19l-3-3M20 13v1.5a3.5 3.5 0 0 1-3.5 3.5H5l3 3" /></I>;
export const CalendarMonthIcon = (p: P) => <I {...p}><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 9.5h17M8 3v4M16 3v4M7.5 13h.01M12 13h.01M16.5 13h.01M7.5 16.5h.01M12 16.5h.01M16.5 16.5h.01" /></I>;
export const WatchIcon = (p: P) => <I {...p}><rect x="6" y="6" width="12" height="12" rx="3.5" /><path d="M9 6l.7-3h4.6L15 6M9 18l.7 3h4.6l.7-3M12 9.5V12l1.6 1.2" /></I>;
export const CameraIcon = (p: P) => <I {...p}><path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.3l1.5-2h5.4l1.5 2h1.3A2.5 2.5 0 0 1 20 8.5v8A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5z" /><circle cx="12" cy="12.5" r="3.3" /></I>;
export const HeartIcon = (p: P) => <I {...p}><path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20z" /></I>;
export const TimerIcon = (p: P) => <I {...p}><circle cx="12" cy="13.5" r="7" /><path d="M12 13.5V10M10 3h4M18.5 7l1.5-1.5" /></I>;
export const StarIcon = (p: P) => <I {...p} fill><path d="M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.8l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" /></I>;
export const UsersIcon = (p: P) => <I {...p}><circle cx="9" cy="8.5" r="3" /><path d="M3.5 19a5.5 5.5 0 0 1 11 0M15.5 5.6a3 3 0 0 1 0 5.8M17 13.6a5.5 5.5 0 0 1 3.5 5.4" /></I>;
export const UserCircleIcon = (p: P) => <I {...p}><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="10" r="2.8" /><path d="M6.8 18.2a6 6 0 0 1 10.4 0" /></I>;
export const LockIcon = (p: P) => <I {...p}><rect x="5" y="10.5" width="14" height="10" rx="2.5" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5M12 14.5v2" /></I>;
export const BellIcon = (p: P) => <I {...p}><path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 2h-14zM10 20.5a2 2 0 0 0 4 0" /></I>;
export const LinkIcon = (p: P) => <I {...p}><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></I>;
export const ChartIcon = (p: P) => <I {...p}><path d="M4 20h16M7 16.5V11M12 16.5V6.5M17 16.5v-4" /></I>;
export const MedalIcon = (p: P) => <I {...p}><circle cx="12" cy="14.5" r="5" /><path d="M8.5 10.5 6 3.5h4l2 4 2-4h4l-2.5 7M12 12.5v4" /></I>;
export const GlobeIcon = (p: P) => <I {...p}><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.4 2.6 3.6 5.4 3.6 8.5s-1.2 5.9-3.6 8.5c-2.4-2.6-3.6-5.4-3.6-8.5S9.6 6.1 12 3.5z" /></I>;
export const DownloadIcon = (p: P) => <I {...p}><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14" /></I>;
export const FlagIcon = (p: P) => <I {...p}><path d="M5.5 21V4.5M5.5 4.5h11l-2 4 2 4h-11" /></I>;
export const ShieldIcon = (p: P) => <I {...p}><path d="M12 3.5 19 6v5.5c0 4.4-3 7.7-7 9-4-1.3-7-4.6-7-9V6z" /><path d="m9 12 2 2 4-4" /></I>;
export const LogoutIcon = (p: P) => <I {...p}><path d="M14 4.5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2H14M10 12h10M16.5 8.5 20 12l-3.5 3.5" /></I>;
export const TicketIcon = (p: P) => <I {...p}><path d="M4 7.5A1.5 1.5 0 0 1 5.5 6h13A1.5 1.5 0 0 1 20 7.5V10a2 2 0 0 0 0 4v2.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 16.5V14a2 2 0 0 0 0-4z" /><path d="M14 6v12" strokeDasharray="2 2" /></I>;
