import { formatDuration, formatTime } from "../format";
import {
  durationOnlyLabel,
  isDurationOnlyPlaceholder,
  isLateUncovered,
  isOnClock,
  type Assignment,
  type JobSite,
  type LocationTrack,
} from "../command/model";
import { asArray, asRecord, asString } from "../command/parse";
import { isStandInEmployee } from "../command/privacy";
import type { BreakGuest, JobOffice, OfficePerson, TodayFilter } from "./types";

export function isBreakAssignment(assignment: Assignment): boolean {
  const kind = assignment.kind.toLowerCase();
  return (
    kind.includes("break") ||
    kind.includes("meal") ||
    kind.includes("rest") ||
    kind === "lunch"
  );
}

export function isOpenBreak(assignment: Assignment): boolean {
  return (
    isBreakAssignment(assignment) &&
    !assignment.standIn &&
    Boolean(assignment.clockInUtc) &&
    !assignment.clockOutUtc
  );
}

export function breakKindLabel(assignment: Assignment): string {
  const kind = assignment.kind.toLowerCase();
  return kind.includes("meal") || kind.includes("lunch") ? "Meal break" : "Rest break";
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

export function isTodayAssignment(assignment: Assignment, today: string): boolean {
  return !assignment.workDate || assignment.workDate === today;
}

export function isMissedAssignment(assignment: Assignment, nowMs: number): boolean {
  if (assignment.kind === "travel" || isBreakAssignment(assignment)) return false;
  if (assignment.employeeId === "openschedules" || assignment.employeeId === "anyemployee") return true;
  return isLateUncovered(assignment, nowMs);
}

export function isMissedToday(assignment: Assignment, today: string, nowMs: number): boolean {
  return isTodayAssignment(assignment, today) && isMissedAssignment(assignment, nowMs);
}

export function isCompletedToday(assignment: Assignment, today: string): boolean {
  if (assignment.standIn || assignment.kind === "travel" || isBreakAssignment(assignment)) return false;
  if (!isTodayAssignment(assignment, today)) return false;
  return Boolean(assignment.clockInUtc && assignment.clockOutUtc);
}

export function completedTodayLabel(count: number, lastOutLabel: string | null): string {
  const shifts = count === 1 ? "1 shift done" : `${count} shifts done`;
  return lastOutLabel ? `${shifts} · last out ${lastOutLabel}` : shifts;
}

export function isTodayOffice(office: JobOffice): boolean {
  return (
    office.missed ||
    office.crew.length > 0 ||
    Boolean(office.upcoming) ||
    office.tone === "completed" ||
    office.completedCount > 0
  );
}

export function todayOfficeRank(office: JobOffice): number {
  if (office.missed || office.tone === "missed") return 0;
  if (office.crew.length > 0 || office.tone === "healthy") return 1;
  if (office.upcoming || office.tone === "upcoming") return 2;
  if (office.tone === "completed" || office.completedCount > 0) return 3;
  return 4;
}

export function sortTodayOffices(offices: JobOffice[]): JobOffice[] {
  return offices.slice().sort((left, right) => {
    const rank = todayOfficeRank(left) - todayOfficeRank(right);
    if (rank !== 0) return rank;
    return left.displayName.localeCompare(right.displayName);
  });
}

export function matchesTodayFilter(office: JobOffice, filter: TodayFilter): boolean {
  if (filter === "all") return isTodayOffice(office);
  if (filter === "active") return office.crew.length > 0 || office.tone === "healthy";
  if (filter === "upcoming") return Boolean(office.upcoming) || office.tone === "upcoming";
  return office.tone === "completed";
}

export function todayGroupLabel(office: JobOffice): "Missed & Active Now" | "Upcoming Today" | "Completed Today" {
  if (office.missed || office.crew.length > 0 || office.tone === "missed" || office.tone === "healthy") {
    return "Missed & Active Now";
  }
  if (office.upcoming || office.tone === "upcoming") return "Upcoming Today";
  return "Completed Today";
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

export function buildBreakRoom(
  assignments: Assignment[],
  shiftKey: (assignment: Assignment) => string,
): BreakGuest[] {
  return assignments.filter(isOpenBreak).map((assignment) => ({
    key: shiftKey(assignment),
    name: assignment.employeeName,
    kindLabel: breakKindLabel(assignment),
    elapsedLabel: elapsedLabel(assignment.elapsedMinutes || assignment.actualPaidMinutes),
    officeName: assignment.displayName,
  }));
}

function relatedAssignments(site: JobSite, assignments: Assignment[]): Assignment[] {
  return assignments.filter(
    (assignment) =>
      (site.jobId.startsWith("name:") ? assignment.displayName === site.displayName : assignment.jobId === site.jobId) ||
      assignment.displayName === site.displayName,
  );
}

function missedShiftLabel(assignment: Assignment | undefined, timeZone: string): string | null {
  if (!assignment) return null;
  if (assignment.employeeId === "openschedules") return "*Open Schedule";
  if (assignment.employeeId === "anyemployee") return "*Any Employee";
  const start = clockLabel(assignment.scheduledStartDisplay, assignment.scheduledStartUtc, timeZone);
  return start ? `Missed shift · ${start}` : "Missed shift";
}

export function assembleTodayOffices(input: {
  sites: JobSite[];
  assignments: Assignment[];
  overtimeNames: Set<string>;
  zombieNames: Set<string>;
  today: string;
  nowMs: number;
  timeZone: string;
  officeKey: (jobId: string | null, displayName: string) => string;
  shiftKey: (assignment: Assignment) => string;
  teamKeyById?: Map<string, string>;
  teamNameById?: Map<string, string>;
}): JobOffice[] {
  const offices = input.sites.map((site) => {
    const related = relatedAssignments(site, input.assignments);
    const teamIds = [...new Set(related.flatMap((assignment) => assignment.teamIds))];
    const crew: OfficePerson[] = related.filter(isWorkOnClock).map((assignment) => ({
      key: input.shiftKey(assignment),
      name: assignment.employeeName,
      clockInLabel: clockLabel(assignment.clockInDisplay, assignment.clockInUtc, input.timeZone),
      durationLabel: elapsedLabel(assignment.elapsedMinutes || assignment.actualPaidMinutes),
      overtime: input.overtimeNames.has(assignment.employeeName) || assignment.overScheduledMinutes > 0,
      zombie: input.zombieNames.has(assignment.employeeName),
    }));
    const upcomingShifts = related.filter((assignment) => isUpcomingToday(assignment, input.today, input.nowMs));
    const missedShifts = related.filter((assignment) => isMissedToday(assignment, input.today, input.nowMs));
    const completedShifts = related
      .filter((assignment) => isCompletedToday(assignment, input.today))
      .slice()
      .sort((left, right) => Date.parse(right.clockOutUtc ?? "") - Date.parse(left.clockOutUtc ?? ""));
    const nextUpcoming = upcomingShifts
      .slice()
      .sort((left, right) => Date.parse(left.scheduledStartUtc ?? "") - Date.parse(right.scheduledStartUtc ?? ""))[0];
    const missed = missedShifts.length > 0;
    const lastCompleted = completedShifts[0];
    const lastOutLabel = lastCompleted
      ? clockLabel(lastCompleted.clockOutDisplay, lastCompleted.clockOutUtc, input.timeZone)
      : null;
    const completedCount = completedShifts.length;
    const completedOnly = completedCount > 0 && crew.length === 0 && !missed && upcomingShifts.length === 0;
    const tone = missed
      ? ("missed" as const)
      : crew.length > 0
        ? ("healthy" as const)
        : upcomingShifts.length > 0
          ? ("upcoming" as const)
          : completedOnly
            ? ("completed" as const)
            : ("quiet" as const);
    const teamKeyById = input.teamKeyById;
    const teamNameById = input.teamNameById;

    return {
      key: input.officeKey(site.jobId.startsWith("name:") ? null : site.jobId, site.displayName),
      displayName: site.displayName,
      teamKeys: teamKeyById
        ? teamIds.map((id) => teamKeyById.get(id)).filter((key): key is string => Boolean(key))
        : teamIds,
      teamNames: teamNameById
        ? teamIds.map((id) => teamNameById.get(id)).filter((name): name is string => Boolean(name))
        : [...new Set(related.flatMap((assignment) => assignment.teamNames))],
      tone,
      activeToday: tone !== "quiet",
      crew,
      upcoming: nextUpcoming
        ? {
            nextTimeLabel:
              clockLabel(nextUpcoming.scheduledStartDisplay, nextUpcoming.scheduledStartUtc, input.timeZone) ?? "Today",
            count: upcomingShifts.length,
          }
        : null,
      missed,
      missedLabel: missed ? missedShiftLabel(missedShifts[0], input.timeZone) : null,
      completedCount,
      completedLabel: completedCount > 0 ? completedTodayLabel(completedCount, lastOutLabel) : null,
    };
  });

  return sortTodayOffices(offices.filter(isTodayOffice));
}
