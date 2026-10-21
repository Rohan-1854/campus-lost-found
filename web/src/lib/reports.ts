export interface ReportData {
  days: number;
  since: string;
  headline: {
    reported: number;
    returned: number;
    returnRate: number | null;
    medianHoursToReturn: number | null;
    lostReports: number;
    lostReportsMatched: number;
    verifications: number;
    verificationFailures: number;
    verificationFailureRate: number | null;
    noShows: number;
    disposed: number;
  };
  outcomes: { returned: number; inStorage: number; beingClaimed: number; awaitingDropoff: number; unclaimed: number; disposed: number };
  hotspots: { name: string; count: number }[];
  categories: { name: string; count: number }[];
  heatmap: { weekdays: string[]; grid: number[][] };
  trend: { week: string; reported: number; returned: number }[];
  inventory: { office: string; inStorage: number; beingClaimed: number; unclaimed: number }[];
  disposalMethods: Record<string, number>;
}

export interface Queues {
  visitsBooked: number;
  verifiedAwaitingHandover: number;
  awaitingDropoff: number;
  overdueDropoff: number;
  disposalQueue: number;
  openMatches: number;
}

export const pct = (v: number | null) => (v == null ? "No data" : `${Math.round(v * 100)}%`);

export function duration(hours: number | null) {
  if (hours == null) return "No data";
  if (hours < 1) return `${Math.round(hours * 60)} min`;
  if (hours < 48) return `${hours.toFixed(hours < 10 ? 1 : 0)} h`;
  return `${(hours / 24).toFixed(1)} days`;
}
