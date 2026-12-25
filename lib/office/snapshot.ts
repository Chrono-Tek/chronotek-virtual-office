import { createHash } from "node:crypto";
import { StreamableHttpMcpClient } from "../mcp";
import { cacheTelemetry } from "../command/cache";
import { runDetectors, type CepFinding } from "../command/cep";
import { CommandGateway, mapPool } from "../command/gateway";
import {
  flattenSchedules,
  flattenShiftBoard,
  isOnClock,
  parseJobs,
  parseRoster,
  parseThresholds,
  parseTracks,
  type Assignment,
  type JobSite,
} from "../command/model";
import { sealRef } from "../command/opaque";
import {
  asArray,
  asRecord,
  asString,
  capabilityIds,
  hasCapability,
  unwrapChronotekPayload,
} from "../command/parse";
import { formatDuration, formatTime, formatWorkDate } from "../format";
import { isStandInEmployee, safeVisibleText, stripCoordinates, stripSensitive } from "../command/privacy";
import { commandCacheScope, operatorCachePrefix } from "../command/scope";
import {
  addDays,
  endOfRegionalDateUtc,
  formatRegionalClock,
  hoursUntilDateEnd,
  regionalToday,
} from "../command/time";
import {
  clockLabel,
  driftFromTrack,
  elapsedLabel,
  isBreakAssignment,
  isMissedAssignment,
  isTravelOnClock,
  isUpcomingToday,
  isWorkOnClock,
  lobbyCountdown,
  parseInfractions,
  startsWithinMinutes,
} from "./floor";
import type { ActionItem, BreakGuest, JobOffice, OfficeSnapshot, WingSummary } from "./types";

function teamScopeHash(teamIds: string[] | null): string {
  if (!teamIds || teamIds.length === 0) return "all";
  return createHash("sha256").update([...teamIds].sort().join(",")).digest("hex").slice(0, 12);
}

function payPeriodSummary(payload: unknown, timeZone: string): { label: string; remaining: string } | null {
  const data = asRecord(unwrapChronotekPayload(payload)) ?? asRecord(payload);
  const periods = asArray(data?.payPeriods);
  const current = periods
    .map((item) => asRecord(item))
    .find((item) => asString(item?.status) === "current");
  if (!current) return null;
  const endDisplay = asString(current.endDateDisplay)?.slice(0, 10) ?? asString(current.endDateUtc);
  const prettyEnd = formatWorkDate(endDisplay, { timeZone }) ?? "current period";
  const endMs =
    (endDisplay ? endOfRegionalDateUtc(endDisplay.slice(0, 10), timeZone) : null) ??
    Date.parse(asString(current.endDateUtc) ?? "");
  if (!Number.isFinite(endMs)) return { label: `Pay period ends ${prettyEnd}`, remaining: "Open" };
  const remainingMs = Math.max(0, endMs - Date.now());
  const hours = Math.round(remainingMs / 36e5);
  const days = Math.floor(hours / 24);
  return {
    label: `Pay period ends ${prettyEnd}`,
    remaining:
      days > 0
        ? `${formatDuration(days * 24 * 60 + (hours % 24) * 60)} left`
        : `${formatDuration(hours * 60)} left`,
  };
}

async function loadThresholds(gateway: CommandGateway): Promise<unknown> {
  const pages: unknown[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 6; page += 1) {
    const payload = await gateway.call<Record<string, unknown>>(
      "get_location_gps_thresholds",
      cursor ? { page_size: 100, cursor } : { page_size: 100 },
      "cold",
      cursor ?? "page-1",
    );
    if (!payload) break;
    pages.push(payload);
    cursor = asString(payload.nextCursor);
    if (!cursor) break;
  }
  return {
    locations: pages.flatMap((page) => asArray(asRecord(page)?.locations)),
  };
}

function officeKey(jobId: string | null, displayName: string): string {
  return sealRef({ kind: "job", id: jobId ?? displayName });
}

function shiftKey(assignment: Assignment): string {
  return sealRef({
    kind: assignment.kind === "travel" ? "travel" : "shift",
    id: assignment.timecardId ?? assignment.employeeId ?? assignment.employeeName,
    extra: assignment.workDate ?? undefined,
  });
}

function findingTarget(finding: CepFinding): string | null {
  if (!finding.targetId) return null;
  return sealRef({
    kind:
      finding.targetKind === "jobsite"
        ? "job"
        : finding.targetKind === "cac"
          ? "cac"
          : finding.targetKind === "travel"
            ? "travel"
            : "shift",
    id: finding.targetId,
    extra: finding.workDate ?? finding.targetKind,
  });
}

export async function buildOfficeSnapshot(input: {
  accessToken: string;
  teamIds?: string[] | null;
  force?: boolean;
}): Promise<OfficeSnapshot> {
  const client = new StreamableHttpMcpClient(input.accessToken);
  await client.initialize();

  const operatorPrefix = operatorCachePrefix(input.accessToken);
  const bootstrap = new CommandGateway(client, `${operatorPrefix}:session`, Boolean(input.force));
  const context = await bootstrap.call("get_agent_context", {}, "warm");
  const contextRecord = asRecord(context) ?? {};
  const profile = asRecord(contextRecord.profile) ?? contextRecord;
  const company = asRecord(profile.company);
  const region = asRecord(profile.region);
  const capabilities = capabilityIds(contextRecord.capabilities ? contextRecord : context);
  const companyId = asString(company?.id) ?? "company";
  const regionId = asString(region?.id) ?? "region";
  const timeZone = asString(region?.ianaTimeZone) ?? "UTC";
  const today = regionalToday(timeZone);
  const scope = commandCacheScope(
    input.accessToken,
    companyId,
    regionId,
    teamScopeHash(input.teamIds ?? null),
  );
  const gateway = new CommandGateway(client, scope, Boolean(input.force));
  gateway.warnings.push(...bootstrap.warnings);
  gateway.retryAfterSeconds = bootstrap.retryAfterSeconds;
  const teamArgs = input.teamIds && input.teamIds.length > 0 ? { team_ids: input.teamIds } : {};
  const datedTeamArgs = { selected_date: today, ...teamArgs };

  const shiftBoard = hasCapability(capabilities, "supervisor.shift_board.read")
    ? await gateway.call("get_shift_board", datedTeamArgs, "live")
    : null;
  const activity = hasCapability(capabilities, "supervisor.activity_feed.read")
    ? await gateway.call("get_activity_feed", { max_items: 50 }, "live")
    : null;
  const schedules = hasCapability(capabilities, "supervisor.schedules.read")
    ? await gateway.call("get_schedules", { group_by: "job", selected_date: today, ...teamArgs }, "warm")
    : null;
  const infractions = hasCapability(capabilities, "supervisor.infractions.read")
    ? await gateway.call("get_infractions", { selected_date: today, resolution_state: "all", ...teamArgs }, "warm")
    : null;
  const overtime = hasCapability(capabilities, "supervisor.reports.read")
    ? await gateway.call(
        "get_supervisor_report",
        { report_type: "overtime-watch", filter: input.teamIds ? { teamIds: input.teamIds } : {} },
        "warm",
      )
    : null;
  const jobs = hasCapability(capabilities, "supervisor.jobs.read")
    ? await gateway.call("get_my_jobs", {}, "cold")
    : null;
  const rosterPayload = hasCapability(capabilities, "supervisor.roster.read")
    ? await gateway.call("get_employees", { operation: "roster", request: teamArgs }, "cold")
    : null;
  const week = hasCapability(capabilities, "timekeeping.week_summary.read")
    ? await gateway.call("get_week_at_a_glance", { weekContaining: today }, "warm")
    : null;
  const cacEnabled = hasCapability(capabilities, "admin.break_compliance.summary");
  const breakCompliance = cacEnabled
    ? await gateway.call("get_break_compliance", { view: "summary", request: {} }, "warm")
    : null;
  const thresholdsPayload = hasCapability(capabilities, "location.gps_thresholds.read")
    ? await loadThresholds(gateway)
    : null;
  const payPeriods = hasCapability(capabilities, "timekeeping.pay_periods.read")
    ? await gateway.call("get_pay_periods", {}, "cold")
    : null;
  const regionsPayload = hasCapability(capabilities, "agent.regions.read")
    ? await gateway.call("get_available_regions", {}, "cold")
    : null;

  const board = flattenShiftBoard(shiftBoard);
  const scheduled = flattenSchedules(schedules);
  const assignments = [...board.assignments];
  for (const assignment of scheduled) {
    if (!assignments.some((item) => item.timecardId && item.timecardId === assignment.timecardId && item.workDate === assignment.workDate)) {
      assignments.push(assignment);
    }
  }

  if (board.weekEnd && hoursUntilDateEnd(board.weekEnd) < 48 && hasCapability(capabilities, "supervisor.schedules.read")) {
    const nextWeek = await gateway.call(
      "get_schedules",
      { group_by: "job", selected_date: addDays(board.weekEnd, 1), ...teamArgs },
      "warm",
      "next-week",
    );
    for (const assignment of flattenSchedules(nextWeek)) {
      if (!assignments.some((item) => item.timecardId && item.timecardId === assignment.timecardId && item.workDate === assignment.workDate)) {
        assignments.push(assignment);
      }
    }
  }

  const liveCards = assignments.filter((assignment) => isOnClock(assignment) || isTravelOnClock(assignment) || (isBreakAssignment(assignment) && assignment.clockInUtc && !assignment.clockOutUtc)).slice(0, 32);
  const trackResults = hasCapability(capabilities, "supervisor.timecard_location_tracks.read")
    ? await mapPool(liveCards, liveCards.length > 8 ? 3 : 4, async (assignment) => {
        if (!assignment.timecardId) return null;
        const payload = await gateway.call(
          "get_timecard_location_tracks",
          { timecard_id: assignment.timecardId },
          "live",
          assignment.timecardId,
        );
        return payload ? parseTracks(payload, assignment) : null;
      })
    : [];

  const tracks = trackResults.flatMap((item) => item?.tracks ?? []);
  const roster = parseRoster(rosterPayload);
  const jobsites = parseJobs(jobs);
  const thresholds = parseThresholds(thresholdsPayload);
  const nowMs = Date.now();
  const findings = runDetectors({
    assignments,
    roster: roster.employees,
    tracks,
    thresholds,
    breakCompliance,
    cacEnabled,
    nowMs,
    weekEnd: board.weekEnd,
    timeZone,
  });

  const siteMap = new Map<string, JobSite>();
  for (const job of jobsites) siteMap.set(job.jobId, job);
  for (const assignment of assignments) {
    if (assignment.jobId && !siteMap.has(assignment.jobId)) {
      siteMap.set(assignment.jobId, {
        jobId: assignment.jobId,
        jobsiteId: assignment.jobsiteId,
        customerId: assignment.customerId,
        displayName: assignment.displayName,
        latitude: assignment.latitude,
        longitude: assignment.longitude,
      });
    } else if (!assignment.jobId && assignment.displayName && assignment.displayName !== "Unnamed job") {
      const synthetic = `name:${assignment.displayName}`;
      if (!siteMap.has(synthetic)) {
        siteMap.set(synthetic, {
          jobId: synthetic,
          jobsiteId: assignment.jobsiteId,
          customerId: assignment.customerId,
          displayName: assignment.displayName,
          latitude: assignment.latitude,
          longitude: assignment.longitude,
        });
      }
    }
  }

  const teamRecords = (roster.teams.length ? roster.teams : board.teams).map((team) => ({
    id: team.teamId,
    key: sealRef({ kind: "team", id: team.teamId }),
    name: team.teamName,
  }));
  const teamKeyById = new Map(teamRecords.map((team) => [team.id, team.key]));
  const teamNameById = new Map(teamRecords.map((team) => [team.id, team.name]));

  const overtimeNames = new Set<string>();
  for (const row of asArray(asRecord(overtime)?.rows)) {
    const record = asRecord(row);
    const name = asString(record?.employeeName);
    const employeeId = asString(record?.employeeId);
    if (!name || isStandInEmployee(employeeId, name)) continue;
    const minutes = Number(record?.overtime1Minutes ?? 0) + Number(record?.overtime2Minutes ?? 0);
    if (minutes > 0 || record?.hasUnresolvedTime === true) overtimeNames.add(name);
  }
  for (const item of asArray(asRecord(week)?.employees)) {
    const record = asRecord(item);
    const employee = asRecord(record?.employee);
    const totals = asRecord(record?.totals);
    const name = [asString(employee?.firstName), asString(employee?.lastName)].filter(Boolean).join(" ");
    const minutes = Number(totals?.overtime1Minutes ?? 0) + Number(totals?.overtime2Minutes ?? 0);
    if (name && minutes > 0) overtimeNames.add(name);
  }

  const zombieNames = new Set(
    findings.filter((finding) => finding.detector === "zombie" && finding.personName).map((finding) => finding.personName!),
  );

  const offices: JobOffice[] = [...siteMap.values()].map((site) => {
    const related = assignments.filter(
      (assignment) =>
        (site.jobId.startsWith("name:") ? assignment.displayName === site.displayName : assignment.jobId === site.jobId) ||
        assignment.displayName === site.displayName,
    );
    const teamIds = [...new Set(related.flatMap((assignment) => assignment.teamIds))];
    const crew = related.filter(isWorkOnClock).map((assignment) => ({
      key: shiftKey(assignment),
      name: assignment.employeeName,
      clockInLabel: clockLabel(assignment.clockInDisplay, assignment.clockInUtc, timeZone),
      durationLabel: elapsedLabel(assignment.elapsedMinutes || assignment.actualPaidMinutes),
      overtime: overtimeNames.has(assignment.employeeName) || assignment.overScheduledMinutes > 0,
      zombie: zombieNames.has(assignment.employeeName),
    }));
    const upcomingShifts = related.filter((assignment) => isUpcomingToday(assignment, today, nowMs));
    const missedShifts = related.filter((assignment) => isMissedAssignment(assignment, nowMs));
    const nextUpcoming = upcomingShifts
      .slice()
      .sort((a, b) => Date.parse(a.scheduledStartUtc ?? "") - Date.parse(b.scheduledStartUtc ?? ""))[0];
    const missed = missedShifts.length > 0;
    const tone = missed
      ? ("missed" as const)
      : crew.length > 0
        ? ("healthy" as const)
        : upcomingShifts.length > 0
          ? ("upcoming" as const)
          : findings.some((finding) => finding.siteName === site.displayName)
            ? ("warning" as const)
            : ("quiet" as const);
    const activeToday =
      crew.length > 0 ||
      upcomingShifts.length > 0 ||
      missed ||
      related.some((assignment) => assignment.workDate === today) ||
      findings.some((finding) => finding.siteName === site.displayName);

    return {
      key: officeKey(site.jobId.startsWith("name:") ? null : site.jobId, site.displayName),
      displayName: site.displayName,
      teamKeys: teamIds.map((id) => teamKeyById.get(id)).filter((key): key is string => Boolean(key)),
      teamNames: teamIds.map((id) => teamNameById.get(id)).filter((name): name is string => Boolean(name)),
      tone,
      activeToday,
      crew,
      upcoming: nextUpcoming
        ? {
            nextTimeLabel:
              clockLabel(nextUpcoming.scheduledStartDisplay, nextUpcoming.scheduledStartUtc, timeZone) ??
              "Today",
            count: upcomingShifts.length,
          }
        : null,
      missed,
      missedLabel: missed
        ? missedShifts[0]?.employeeId === "openschedules"
          ? "*Open Schedule"
          : missedShifts[0]?.employeeId === "anyemployee"
            ? "*Any Employee"
            : `Missed shift${
                clockLabel(missedShifts[0]?.scheduledStartDisplay ?? null, missedShifts[0]?.scheduledStartUtc ?? null, timeZone)
                  ? ` · ${clockLabel(missedShifts[0]?.scheduledStartDisplay ?? null, missedShifts[0]?.scheduledStartUtc ?? null, timeZone)}`
                  : ""
              }`
        : null,
    };
  });

  const officeByName = new Map(offices.map((office) => [office.displayName, office]));
  const officeByJobId = new Map(
    [...siteMap.values()].map((site) => [
      site.jobId,
      offices.find((office) => office.displayName === site.displayName) ?? null,
    ]),
  );

  const travelFleet = assignments.filter(isTravelOnClock).map((assignment) => {
    const destinationName = assignment.travel?.to.displayName ?? assignment.displayName;
    const destination =
      (assignment.travel?.to.jobId ? officeByJobId.get(assignment.travel.to.jobId) : null) ??
      officeByName.get(destinationName) ??
      null;
    return {
      key: shiftKey(assignment),
      name: assignment.employeeName,
      destinationName,
      destinationOfficeKey: destination?.key ?? null,
      destinationWingName: destination?.teamNames[0] ?? null,
      elapsedLabel: elapsedLabel(assignment.elapsedMinutes || assignment.actualPaidMinutes),
      etaLabel:
        assignment.travel?.estimatedMinutes != null
          ? formatDuration(Math.max(0, assignment.travel.estimatedMinutes - (assignment.elapsedMinutes || 0)))
          : null,
    };
  });

  const breakRoom: BreakGuest[] = assignments
    .filter(
      (assignment) =>
        isBreakAssignment(assignment) &&
        !assignment.standIn &&
        Boolean(assignment.clockInUtc) &&
        !assignment.clockOutUtc,
    )
    .map((assignment) => ({
      key: shiftKey(assignment),
      name: assignment.employeeName,
      kindLabel: assignment.kind.toLowerCase().includes("meal") || assignment.kind.toLowerCase().includes("lunch")
        ? "Meal break"
        : "Rest break",
      elapsedLabel: elapsedLabel(assignment.elapsedMinutes || assignment.actualPaidMinutes),
      officeName: assignment.displayName,
    }));

  if (cacEnabled) {
    for (const finding of findings.filter((item) => item.severity === "cac" && item.personName)) {
      if (breakRoom.some((guest) => guest.name === finding.personName)) continue;
      breakRoom.push({
        key: sealRef({ kind: "cac", id: finding.targetId ?? finding.personName ?? "cac", extra: finding.workDate ?? undefined }),
        name: finding.personName!,
        kindLabel: "Break compliance",
        elapsedLabel: finding.impact || "Review",
        officeName: finding.siteName,
      });
    }
  }

  const lobby = assignments
    .filter((assignment) => startsWithinMinutes(assignment, nowMs, 60))
    .map((assignment) => ({
      key: shiftKey(assignment),
      name: assignment.employeeName,
      countdownLabel: lobbyCountdown(assignment, nowMs, timeZone),
      officeName: assignment.displayName,
      officeKey: officeByName.get(assignment.displayName)?.key ?? null,
    }));

  const driftMap = new Map<string, OfficeSnapshot["drift"][number]>();
  for (const track of tracks) {
    const flag = driftFromTrack(track);
    if (!flag) continue;
    const assignment = assignments.find((item) => item.timecardId === track.timecardId);
    if (!assignment || assignment.standIn || !assignment.clockInUtc || assignment.clockOutUtc) continue;
    const key = shiftKey(assignment);
    driftMap.set(key, {
      key,
      name: assignment.employeeName,
      siteName: assignment.displayName,
      officeKey: officeByName.get(assignment.displayName)?.key ?? null,
      flag,
    });
  }
  for (const infraction of parseInfractions(infractions)) {
    const assignment =
      assignments.find((item) => infraction.timecardId && item.timecardId === infraction.timecardId) ??
      assignments.find(
        (item) =>
          (infraction.employeeId && item.employeeId === infraction.employeeId) ||
          (infraction.employeeName && item.employeeName === infraction.employeeName),
      );
    if (!assignment || assignment.standIn) continue;
    const key = shiftKey(assignment);
    driftMap.set(key, {
      key,
      name: assignment.employeeName,
      siteName: infraction.siteName ?? assignment.displayName,
      officeKey: officeByName.get(infraction.siteName ?? assignment.displayName)?.key ?? null,
      flag: infraction.flag,
    });
  }
  const drift = [...driftMap.values()];

  const teams: WingSummary[] = teamRecords.map((team) => {
    const wingOffices = offices.filter((office) => office.teamKeys.includes(team.key));
    return {
      key: team.key,
      name: team.name,
      onSite: wingOffices.reduce((sum, office) => sum + office.crew.length, 0),
      alerts: findings.filter((finding) => wingOffices.some((office) => office.displayName === finding.siteName)).length,
      officeCount: wingOffices.length,
      crewPreview: wingOffices.flatMap((office) => office.crew.map((person) => person.name)).slice(0, 3),
    };
  });

  const unassignedOffices = offices.filter((office) => office.teamKeys.length === 0);
  if (unassignedOffices.length > 0) {
    teams.push({
      key: "wing:unassigned",
      name: "Unassigned",
      onSite: unassignedOffices.reduce((sum, office) => sum + office.crew.length, 0),
      alerts: findings.filter((finding) => unassignedOffices.some((office) => office.displayName === finding.siteName)).length,
      officeCount: unassignedOffices.length,
      crewPreview: unassignedOffices.flatMap((office) => office.crew.map((person) => person.name)).slice(0, 3),
    });
  }

  const actionQueue: ActionItem[] = findings.map((finding) => {
    const office = finding.siteName ? officeByName.get(finding.siteName) : null;
    const zone =
      finding.detector === "route-cac" && finding.targetKind === "travel"
        ? ("fleet" as const)
        : finding.detector === "route-cac" && finding.severity === "cac"
          ? ("break" as const)
          : drift.some((guest) => guest.name === finding.personName)
            ? ("drift" as const)
            : null;
    return {
      key: sealRef({ kind: "finding", id: finding.id }),
      severity: finding.severity,
      title: finding.title,
      detail: finding.detail,
      personName: finding.personName,
      siteName: finding.siteName,
      impact: finding.impact,
      targetKey: findingTarget(finding),
      targetOfficeKey: office?.key ?? null,
      targetZone: zone,
      bench: (finding.bench ?? []).map((candidate) => ({
        name: candidate.name,
        distanceLabel: candidate.reason,
        reason: candidate.reason,
      })),
    };
  });

  const regionsSource = Array.isArray(regionsPayload)
    ? regionsPayload
    : asArray(asRecord(regionsPayload)?.regions ?? asRecord(regionsPayload)?.data);
  const regions = regionsSource.flatMap((item) => {
    const record = asRecord(item);
    const id = asString(record?.id);
    const name = asString(record?.name);
    if (!id || !name) return [];
    return [{ key: sealRef({ kind: "region", id }), name, current: record?.isCurrent === true }];
  });

  const activityEvents = asArray(asRecord(activity)?.activityEvents).flatMap((item) => {
    const record = asRecord(item);
    const atUtc = asString(record?.eventTimeUtc);
    if (!atUtc) return [];
    const person = [asString(record?.firstName), asString(record?.lastName)].filter(Boolean).join(" ");
    if (isStandInEmployee(asString(record?.employeeId), person)) return [];
    const site = asString(record?.jobsiteName) ?? asString(record?.customerName);
    return [
      {
        key: sealRef({
          kind: "shift",
          id: asString(record?.timecardId) ?? asString(record?.timetoken) ?? atUtc,
        }),
        label: safeVisibleText(
          [
            formatTime(asString(record?.eventTimeDisplay) ?? atUtc, { timeZone }),
            person || null,
            asString(record?.eventTypeName),
            site,
          ]
            .filter(Boolean)
            .join(" · "),
          "Activity",
        ),
        atUtc,
        kind: asString(record?.eventTypeKey) ?? "activity",
      },
    ];
  });

  const stale = gateway.warnings.some((warning) => warning.stale);
  const snapshot: OfficeSnapshot = {
    sample: false,
    generatedAtUtc: new Date().toISOString(),
    workdayDate: board.selectedDate ?? today,
    sync: {
      status: stale || gateway.warnings.length > 0 ? "stale" : "live",
      label: stale || gateway.warnings.length > 0 ? "Stale · retrying" : `Live · ${formatRegionalClock(timeZone)}`,
      timeZone,
      retryAfterSeconds: gateway.retryAfterSeconds,
    },
    profile: {
      operatorName: asString(profile.name),
      companyName: asString(company?.name),
      regionName: asString(region?.name),
      timeZone,
      role: asString(profile.role),
    },
    capabilities,
    canReadRegions: hasCapability(capabilities, "agent.regions.read"),
    canSwitchRegion: hasCapability(capabilities, "agent.region.switch"),
    teams,
    regions,
    payPeriod: payPeriodSummary(payPeriods, timeZone),
    kpis: {
      activeJobs: offices.filter((office) => office.activeToday).length,
      onSite: offices.reduce((sum, office) => sum + office.crew.length, 0),
      inTransit: travelFleet.length,
      onBreak: breakRoom.length,
      alerts: actionQueue.length,
    },
    offices,
    travelFleet,
    breakRoom,
    lobby,
    drift,
    actionQueue,
    timeline: [
      ...activityEvents,
      ...assignments
        .filter((assignment) => assignment.workDate === (board.selectedDate ?? today) && !assignment.standIn)
        .flatMap((assignment) => {
          if (!assignment.clockInUtc) return [];
          return [
            {
              key: shiftKey(assignment),
              label: `${assignment.employeeName} · ${assignment.displayName}`,
              atUtc: assignment.clockInUtc,
              kind: assignment.kind,
            },
          ];
        }),
    ],
    cache: cacheTelemetry(scope),
    warnings: gateway.warnings,
    footer: "Operational management view — not certified payroll",
  };

  return stripCoordinates(stripSensitive(snapshot));
}
