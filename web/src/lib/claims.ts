import type { PublicItem } from "./items";

export interface Slot {
  start: string;
  end: string;
  left: number;
}

export interface ClaimView {
  _id: string;
  code: string;
  status: "scheduled" | "verified" | "rejected" | "completed" | "cancelled" | "no_show";
  statement: string;
  item: PublicItem | null;
  appointment: {
    slotStart: string;
    slotEnd: string;
    status: string;
    office: { name: string; landmark: string; phone: string } | null;
  } | null;
  handoverCode: string | null;
  createdAt: string;
}

export const CLAIM_STATUS: Record<ClaimView["status"], { label: string; tone: "custody" | "pending" | "returned" | "closed" }> = {
  scheduled: { label: "Visit booked", tone: "custody" },
  verified: { label: "Verified, collecting", tone: "custody" },
  completed: { label: "Collected", tone: "returned" },
  rejected: { label: "Not handed over", tone: "closed" },
  cancelled: { label: "Cancelled", tone: "closed" },
  no_show: { label: "Missed visit", tone: "closed" },
};

const TZ = "Asia/Kolkata";

export function slotTime(iso: string) {
  return new Date(iso).toLocaleTimeString("en-IN", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
}

export function slotDay(iso: string) {
  return new Date(iso).toLocaleDateString("en-IN", { timeZone: TZ, weekday: "long", day: "numeric", month: "long" });
}

export function dayChip(day: string) {
  const d = new Date(`${day}T12:00:00+05:30`);
  return {
    weekday: d.toLocaleDateString("en-IN", { timeZone: TZ, weekday: "short" }),
    date: d.toLocaleDateString("en-IN", { timeZone: TZ, day: "numeric", month: "short" }),
  };
}
