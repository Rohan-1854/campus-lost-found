import type { TagTone } from "@/components/ClaimTag";

export interface ItemOffice {
  _id: string;
  name: string;
  landmark: string;
  location: { lat: number; lng: number };
  opensAt: string;
  closesAt: string;
  phone: string;
}

export interface ReporterItem {
  _id: string;
  refCode: string;
  title: string;
  description: string;
  color: string;
  brand: string;
  category: { _id: string; name: string; slug: string } | null;
  foundBlock: { _id: string; name: string; code: string; location: { lat: number; lng: number } } | null;
  foundSpot: string;
  foundAt: string;
  photos: string[];
  office: ItemOffice | null;
  dropOffDeadline: string;
  status: string;
  receivedAt: string | null;
  returnedAt: string | null;
  createdAt: string;
}

export interface CustodyStep {
  action: string;
  at: string;
  office: string | null;
  officer: string | null;
  note: string;
}

export const STATUS: Record<string, { label: string; tone: TagTone }> = {
  awaiting_dropoff: { label: "Take to security", tone: "pending" },
  in_custody: { label: "With security", tone: "custody" },
  claim_in_progress: { label: "Owner visiting", tone: "custody" },
  returned: { label: "Returned", tone: "returned" },
  unclaimed: { label: "Unclaimed", tone: "closed" },
  disposed: { label: "Disposed", tone: "closed" },
  cancelled: { label: "Withdrawn", tone: "closed" },
};

export const CUSTODY_LABELS: Record<string, string> = {
  reported: "Reported by finder",
  received: "Received by security",
  moved: "Moved",
  handed_over: "Handed to verified owner",
  marked_unclaimed: "Marked unclaimed",
  disposed: "Disposed",
  cancelled: "Report withdrawn",
};

export function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** "5 h 20 min left" / "overdue by 2 h" */
export function timeLeft(iso: string, now = Date.now()) {
  const diff = new Date(iso).getTime() - now;
  const abs = Math.abs(diff);
  const h = Math.floor(abs / 3600000);
  const m = Math.floor((abs % 3600000) / 60000);
  const text = h > 0 ? `${h} h ${m} min` : `${m} min`;
  return diff >= 0 ? `${text} left` : `overdue by ${text}`;
}

export function directionsUrl(loc: { lat: number; lng: number }) {
  return `https://www.google.com/maps/dir/?api=1&destination=${loc.lat},${loc.lng}&travelmode=walking`;
}

export interface DeskRow extends ReporterItem {
  reporterName: string;
  storageSlot: string;
}

export interface QA {
  question: string;
  answer: string;
}

export interface StaffItem extends ReporterItem {
  officerPhotos: string[];
  locationPhoto: string | null;
  reporter: { _id: string; name: string; email: string; registrationId: string; phone: string; department: string } | null;
  custody: { receivedBy: string | null; receivedAt: string | null; storageSlot: string; conditionNote: string };
  privateDetails: { hiddenDetails: string; questions: QA[] } | null;
  registeredTag: { tagCode: string; title: string; ownerName: string; ownerRegistrationId: string } | null;
}

export interface StaffCustodyStep extends CustodyStep {
  fromUser: string | null;
  storageSlot: string;
}

export function daysSince(iso: string | null, now = Date.now()) {
  if (!iso) return 0;
  return Math.floor((now - new Date(iso).getTime()) / 86400000);
}

export interface PublicItem {
  _id: string;
  refCode: string;
  title: string;
  description: string;
  color: string;
  brand: string;
  category: { _id: string; name: string; slug: string } | null;
  foundBlock: { _id: string; name: string; code: string; type: string } | null;
  foundOn: string | null;
  photos: string[];
  /** ID cards, wallets: photos stay at the desk so they can't help a false claim */
  photosHidden?: boolean;
  office: { _id: string; name: string; landmark: string; opensAt: string; closesAt: string } | null;
  status: string;
}

export interface Match {
  _id: string;
  score: number;
  reasons: string[];
  item: PublicItem;
}

export interface LostReportView {
  _id: string;
  title: string;
  description: string;
  color: string;
  brand: string;
  category: { _id: string; name: string } | null;
  lostBlock: { _id: string; name: string } | null;
  lostSpot: string;
  lostFrom: string;
  lostTo: string;
  photos: string[];
  status: "open" | "matched" | "recovered" | "closed";
  lastMatchedAt: string | null;
  createdAt: string;
  matches: Match[];
}

export function formatDay(isoDay: string) {
  return new Date(`${isoDay}T12:00:00`).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}
