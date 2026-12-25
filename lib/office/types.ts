import type { CepFinding } from "../command/cep";
import type { cacheTelemetry } from "../command/cache";

export type OfficeTone = "healthy" | "upcoming" | "missed" | "completed" | "quiet" | "warning";

export type TodayFilter = "all" | "active" | "upcoming" | "done";

export type OfficePerson = {
  key: string;
  name: string;
  clockInLabel: string | null;
  durationLabel: string | null;
  overtime: boolean;
  zombie: boolean;
};

export type JobOffice = {
  key: string;
  displayName: string;
  teamKeys: string[];
  teamNames: string[];
  tone: OfficeTone;
  activeToday: boolean;
  crew: OfficePerson[];
  upcoming: { nextTimeLabel: string; count: number } | null;
  missed: boolean;
  missedLabel: string | null;
  completedCount: number;
  completedLabel: string | null;
};

export type WingSummary = {
  key: string;
  name: string;
  onSite: number;
  alerts: number;
  officeCount: number;
  crewPreview: string[];
};

export type TravelRider = {
  key: string;
  name: string;
  destinationName: string;
  destinationOfficeKey: string | null;
  destinationWingName: string | null;
  elapsedLabel: string;
  etaLabel: string | null;
};

export type BreakGuest = {
  key: string;
  name: string;
  kindLabel: string;
  elapsedLabel: string;
  officeName: string | null;
};

export type LobbyGuest = {
  key: string;
  name: string;
  countdownLabel: string;
  officeName: string;
  officeKey: string | null;
};

export type DriftGuest = {
  key: string;
  name: string;
  siteName: string;
  officeKey: string | null;
  flag: string;
};

export type ActionItem = {
  key: string;
  severity: CepFinding["severity"];
  title: string;
  detail: string;
  personName: string | null;
  siteName: string | null;
  impact: string | null;
  targetKey: string | null;
  targetOfficeKey: string | null;
  targetZone: "fleet" | "break" | "lobby" | "drift" | null;
  bench: Array<{ name: string; distanceLabel: string; reason: string }>;
};

export type OfficeSnapshot = {
  sample: boolean;
  generatedAtUtc: string;
  workdayDate: string;
  sync: {
    status: "live" | "stale" | "sample";
    label: string;
    timeZone: string;
    retryAfterSeconds: number | null;
  };
  profile: {
    operatorName: string | null;
    companyName: string | null;
    regionName: string | null;
    timeZone: string;
    role: string | null;
  };
  capabilities: string[];
  canReadRegions: boolean;
  canSwitchRegion: boolean;
  teams: WingSummary[];
  regions: Array<{ key: string; name: string; current: boolean }>;
  payPeriod: { label: string; remaining: string } | null;
  kpis: {
    activeJobs: number;
    onSite: number;
    inTransit: number;
    onBreak: number;
    alerts: number;
  };
  offices: JobOffice[];
  travelFleet: TravelRider[];
  breakRoom: BreakGuest[];
  lobby: LobbyGuest[];
  drift: DriftGuest[];
  actionQueue: ActionItem[];
  timeline: Array<{
    key: string;
    label: string;
    atUtc: string;
    kind: string;
  }>;
  cache: ReturnType<typeof cacheTelemetry>;
  warnings: Array<{ tool: string; message: string; stale: boolean }>;
  footer: string;
};

export type InspectorDetail = {
  title?: string;
  kind?: string;
  siteName?: string;
  status?: string | null;
  statusTone?: string;
  scheduled?: string | null;
  workDate?: string | null;
  liveDuration?: string | null;
  scheduledDuration?: string | null;
  clockIn?: string | null;
  clockOut?: string | null;
  events?: Array<{ time?: string; name?: string; category?: string | null; label?: string } | string>;
  lines?: string[];
  bench?: Array<{ name: string; distanceLabel: string; reason: string }>;
  error?: string;
};
