import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { containsCoordinateLeak, containsSensitiveLeak, visibleTextHasRawId } from "../lib/command/privacy";
import {
  assembleTodayOffices,
  buildBreakRoom,
  driftFlagFromText,
  isBreakAssignment,
  isOpenBreak,
  isTravelOnClock,
  lobbyCountdown,
  parseInfractions,
  startsWithinMinutes,
} from "../lib/office/floor";
import { buildSampleSnapshot, inspectSampleEntity } from "../lib/office/sample";
import type { Assignment, JobSite } from "../lib/command/model";
import type { CepFinding } from "../lib/command/cep";

function assignment(overrides: Partial<Assignment> = {}): Assignment {
  return {
    timecardId: "card-1",
    shiftId: "shift-1",
    kind: "work",
    status: "scheduled",
    employeeId: "emp-1",
    employeeName: "Alex Rivera",
    standIn: false,
    standInLabel: null,
    teamIds: ["team-1"],
    teamNames: ["North"],
    jobId: "job-1",
    jobsiteId: "site-1",
    customerId: "cust-1",
    displayName: "Riverside Medical",
    workDate: "2026-12-23",
    scheduledStartUtc: "2026-12-23T18:00:00Z",
    scheduledEndUtc: "2026-12-23T22:00:00Z",
    scheduledStartDisplay: "2026-12-23T13:00:00",
    scheduledEndDisplay: "2026-12-23T17:00:00",
    clockInUtc: null,
    clockOutUtc: null,
    clockInDisplay: null,
    clockOutDisplay: null,
    overScheduledMinutes: 0,
    elapsedMinutes: 0,
    remainingMinutes: 0,
    scheduledPaidMinutes: 240,
    actualPaidMinutes: null,
    isDurationOnly: false,
    isMergeDay: false,
    wasDurationOnlySchedule: false,
    hasCriticalIssues: false,
    hasWarningIssues: false,
    hasUnresolvedIssues: false,
    latitude: null,
    longitude: null,
    travel: null,
    ...overrides,
  };
}

describe("virtual office floor model", () => {
  it("classifies travel, breaks, lobby starts, and drift flags without GPS", () => {
    assert.equal(isTravelOnClock(assignment({ kind: "travel", status: "in_progress", clockInUtc: "2026-12-23T17:40:00Z" })), true);
    assert.equal(isBreakAssignment(assignment({ kind: "meal_break" })), true);
    assert.equal(startsWithinMinutes(assignment(), Date.parse("2026-12-23T17:35:00Z"), 60), true);
    assert.match(lobbyCountdown(assignment(), Date.parse("2026-12-23T17:35:00Z"), "America/New_York"), /Starts in 25m/);
    assert.equal(driftFlagFromText("notlocatedatjob"), "Not At Jobsite");
    assert.equal(driftFlagFromText("Left Jobsite"), "Left Jobsite");
  });

  it("parses off-site infractions and keeps sample snapshots free of secrets, coordinates, and UUIDs", () => {
    const infractions = parseInfractions({
      infractions: [
        {
          employeeName: "Harper Quinn",
          jobName: "Oakridge Plaza",
          name: "Not At Jobsite",
          timecardId: "card-9",
        },
      ],
    });
    assert.equal(infractions[0]?.flag, "Not At Jobsite");

    const snapshot = buildSampleSnapshot(new Date("2026-12-23T17:42:00Z"));
    assert.equal(snapshot.sample, true);
    assert.ok(snapshot.offices.some((office) => office.displayName === "Metro Tower" && office.missed));
    assert.equal(snapshot.travelFleet.length, 3);
    assert.equal(snapshot.breakRoom.length, 2);
    assert.equal(snapshot.lobby.length, 2);
    assert.equal(snapshot.drift.length, 2);
    assert.equal(snapshot.offices.some((office) => office.displayName === "Westfield Annex"), false);
    assert.equal(snapshot.offices.some((office) => office.tone === "quiet"), false);
    assert.ok(snapshot.offices.some((office) => office.displayName === "Lakeside Warehouse" && office.completedCount === 2));
    assert.equal(
      snapshot.offices.find((office) => office.displayName === "Lakeside Warehouse")?.completedLabel,
      "2 shifts done · last out 2:15 PM",
    );
    assert.equal(snapshot.breakRoom.every((guest) => guest.kindLabel === "Meal break" || guest.kindLabel === "Rest break"), true);
    assert.equal(snapshot.breakRoom.some((guest) => guest.kindLabel === "Break compliance"), false);
    assert.ok(snapshot.actionQueue.some((item) => item.severity === "cac"));
    assert.equal(containsSensitiveLeak(snapshot), false);
    assert.equal(containsCoordinateLeak(snapshot), false);
    assert.equal(visibleTextHasRawId(JSON.stringify(snapshot)), false);
    assert.equal(inspectSampleEntity("sample:job:metro").title, "Metro Tower");
    assert.equal(inspectSampleEntity("sample:job:lakeside").status, "Completed today");
  });

  it("keeps California break-compliance findings out of the Break Room", () => {
    const onBreak = assignment({
      kind: "meal_break",
      status: "in_progress",
      clockInUtc: "2026-12-23T18:10:00Z",
      elapsedMinutes: 18,
    });
    const finishedBreak = assignment({
      timecardId: "card-2",
      employeeName: "Jordan Hale",
      kind: "rest_break",
      status: "completed",
      clockInUtc: "2026-12-23T17:00:00Z",
      clockOutUtc: "2026-12-23T17:10:00Z",
    });
    const cacFinding: Pick<CepFinding, "severity" | "personName"> = {
      severity: "cac",
      personName: "Priya Shah",
    };
    const guests = buildBreakRoom([onBreak, finishedBreak], (item) => item.timecardId ?? item.employeeName);
    assert.equal(isOpenBreak(onBreak), true);
    assert.equal(guests.length, 1);
    assert.equal(guests[0]?.name, "Alex Rivera");
    assert.equal(guests[0]?.kindLabel, "Meal break");
    assert.equal(guests.some((guest) => guest.name === cacFinding.personName), false);
    assert.equal(guests.some((guest) => guest.kindLabel === "Break compliance"), false);
  });

  it("excludes inactive catalog jobs and records completed-today metadata", () => {
    const today = "2026-12-23";
    const nowMs = Date.parse("2026-12-23T20:00:00Z");
    const sites: JobSite[] = [
      {
        jobId: "job-vacant",
        jobsiteId: "site-vacant",
        customerId: "cust-1",
        displayName: "Westfield Annex",
        latitude: null,
        longitude: null,
      },
      {
        jobId: "job-done",
        jobsiteId: "site-done",
        customerId: "cust-1",
        displayName: "Lakeside Warehouse",
        latitude: null,
        longitude: null,
      },
      {
        jobId: "job-live",
        jobsiteId: "site-live",
        customerId: "cust-1",
        displayName: "Riverside Medical",
        latitude: null,
        longitude: null,
      },
    ];
    const offices = assembleTodayOffices({
      sites,
      assignments: [
        assignment({
          jobId: "job-live",
          displayName: "Riverside Medical",
          status: "in_progress",
          clockInUtc: "2026-12-23T13:05:00Z",
          clockInDisplay: "2026-12-23T08:05:00",
          elapsedMinutes: 200,
        }),
        assignment({
          timecardId: "card-done-1",
          jobId: "job-done",
          displayName: "Lakeside Warehouse",
          employeeName: "Elena Voss",
          status: "completed",
          clockInUtc: "2026-12-23T13:00:00Z",
          clockOutUtc: "2026-12-23T18:00:00Z",
          clockInDisplay: "2026-12-23T08:00:00",
          clockOutDisplay: "2026-12-23T13:00:00",
        }),
        assignment({
          timecardId: "card-done-2",
          jobId: "job-done",
          displayName: "Lakeside Warehouse",
          employeeName: "Chris Adeyemi",
          status: "completed",
          clockInUtc: "2026-12-23T14:00:00Z",
          clockOutUtc: "2026-12-23T19:15:00Z",
          clockInDisplay: "2026-12-23T09:00:00",
          clockOutDisplay: "2026-12-23T14:15:00",
        }),
      ],
      overtimeNames: new Set(),
      zombieNames: new Set(),
      today,
      nowMs,
      timeZone: "America/New_York",
      officeKey: (jobId, displayName) => jobId ?? displayName,
      shiftKey: (item) => item.timecardId ?? item.employeeName,
    });

    assert.equal(offices.some((office) => office.displayName === "Westfield Annex"), false);
    assert.equal(offices.length, 2);
    const live = offices.find((office) => office.displayName === "Riverside Medical");
    const done = offices.find((office) => office.displayName === "Lakeside Warehouse");
    assert.equal(live?.tone, "healthy");
    assert.equal(done?.tone, "completed");
    assert.equal(done?.completedCount, 2);
    assert.equal(done?.completedLabel, "2 shifts done · last out 2:15 PM");
    assert.equal(offices[0]?.displayName, "Riverside Medical");
    assert.equal(offices[1]?.displayName, "Lakeside Warehouse");
  });
});
