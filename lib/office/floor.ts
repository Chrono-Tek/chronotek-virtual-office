import { formatDuration, formatTime } from "../format";
import {
  durationOnlyLabel,
  isDurationOnlyPlaceholder,
  isLateUncovered,
  isOnClock,
  type Assignment,
  type LocationTrack,
} from "../command/model";
import { asArray, asRecord, asString } from "../command/parse";
import { isStandInEmployee } from "../command/privacy";

export function isBreakAssignment(assignment: Assignment): boolean {
  const kind = assignment.kind.toLowerCase();
  return (
    kind.includes("break") ||
    kind.includes("meal") ||
    kind.includes("rest") ||
    kind === "lunch"
  );
}

export function isTravelOnClock(assignment: Assignment): boolean {
  return (
    assignment.kind === "travel" &&
    !assignment.standIn &&
    Boolean(assignment.clockInUtc) &&
    !assignment.clockOutUtc
  );
}

export function isWorkOnClock(assignment: Assignment): boolean {
  return isOnClock(assignment) && !isBreakAssignment(assignment);
}

export function startsWithinMinutes(assignment: Assignment, nowMs: number, minutes: number): boolean {
  if (assignment.standIn || assignment.kind === "travel" || isBreakAssignment(assignment)) return false;
  if (assignment.clockInUtc || assignment.status !== "scheduled") return false;
  if (isDurationOnlyPlaceholder(assignment) || durationOnlyLabel(assignment) === "Any Day") return false;
  if (!assignment.scheduledStartUtc) return false;
  const start = Date.parse(assignment.scheduledStartUtc);
  if (!Number.isFinite(start)) return false;
  const delta = start - nowMs;
  return delta >= 0 && delta <= minutes * 60_000;
}

export function lobbyCountdown(
  assignment: Assignment,
  nowMs: number,
  timeZone: string,
): string {
  const start = assignment.scheduledStartUtc ? Date.parse(assignment.scheduledStartUtc) : NaN;
  const minutes = Number.isFinite(start) ? Math.max(0, Math.round((start - nowMs) / 60_000)) : 0;
  const clock =
    formatTime(assignment.scheduledStartDisplay ?? assignment.scheduledStartUtc, { timeZone }) ??
    "soon";
  return `Starts in ${minutes}m · ${clock}`;
}

export function isMissedAssignment(assignment: Assignment, nowMs: number): boolean {
  if (assignment.kind === "travel" || isBreakAssignment(assignment)) return false;
  if (assignment.employeeId === "openschedules" || assignment.employeeId === "anyemployee") return true;
  return isLateUncovered(assignment, nowMs);
}

export function isUpcomingToday(assignment: Assignment, today: string, nowMs: number): boolean {
  if (assignment.workDate && assignment.workDate !== today) return false;
  if (assignment.standIn || assignment.kind === "travel" || isBreakAssignment(assignment)) return false;
  if (assignment.clockInUtc) return false;
  if (assignment.status !== "scheduled") return false;
  if (isDurationOnlyPlaceholder(assignment)) return true;
  if (!assignment.scheduledStartUtc) return Boolean(assignment.workDate === today);
  const start = Date.parse(assignment.scheduledStartUtc);
  return Number.isFinite(start) ? start >= nowMs - 5 * 60_000 : true;
}

export function driftFlagFromText(value: string | null | undefined): string | null {
  if (!value) return null;
  const text = value.toLowerCase();
  if (text.includes("left") && (text.includes("jobsite") || text.includes("job site") || text.includes("fence"))) {
    return "Left Jobsite";
  }
  if (
    text.includes("notlocated") ||
    text.includes("not at job") ||
    text.includes("not at the job") ||
    text.includes("outside") ||
    text.includes("geofence")
  ) {
    return "Not At Jobsite";
  }
  return null;
}

export function driftFromTrack(track: LocationTrack): string | null {
  return driftFlagFromText(`${track.trackResult ?? ""} ${track.trackType ?? ""}`);
}

export type ParsedInfraction = {
  employeeId: string | null;
  employeeName: string | null;
  siteName: string | null;
  timecardId: string | null;
  flag: string;
};

export function parseInfractions(payload: unknown): ParsedInfraction[] {
  const root = asRecord(payload) ?? {};
  const rows = [
    ...asArray(root.infractions),
    ...asArray(root.issues),
    ...asArray(root.items),
    ...asArray(root.rows),
    ...asArray(root.data),
  ];
  const parsed: ParsedInfraction[] = [];
  for (const item of rows) {
    const record = asRecord(item);
    if (!record) continue;
    const employee = asRecord(record.employee);
    const job = asRecord(record.job);
    const name =
      asString(record.employeeName) ??
      [asString(employee?.firstName), asString(employee?.lastName)].filter(Boolean).join(" ") ??
      asString(employee?.name);
    const employeeId = asString(record.employeeId) ?? asString(employee?.id) ?? asString(employee?.employeeId);
    if (isStandInEmployee(employeeId, name || null)) continue;
    const flag = driftFlagFromText(
      [
        asString(record.name),
        asString(record.category),
        asString(record.type),
        asString(record.infractionType),
        asString(record.kind),
        asString(record.summary),
      ]
        .filter(Boolean)
        .join(" "),
    );
    if (!flag) continue;
    parsed.push({
      employeeId,
      employeeName: name || null,
      siteName:
        asString(record.jobName) ??
        asString(record.jobsiteName) ??
        asString(job?.displayName) ??
        asString(job?.name),
      timecardId: asString(record.timecardId),
      flag,
    });
  }
  return parsed;
}

export function elapsedLabel(minutes: number | null | undefined): string {
  return formatDuration(minutes ?? 0) ?? "0m";
}

export function clockLabel(
  display: string | null,
  utc: string | null,
  timeZone: string,
): string | null {
  return formatTime(display ?? utc, { timeZone });
}
