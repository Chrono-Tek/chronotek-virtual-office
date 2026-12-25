import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { containsCoordinateLeak, containsSensitiveLeak, visibleTextHasRawId } from "../lib/command/privacy";
import {
  driftFlagFromText,
  isBreakAssignment,
  isTravelOnClock,
  lobbyCountdown,
  parseInfractions,
  startsWithinMinutes,
} from "../lib/office/floor";
import { buildSampleSnapshot, inspectSampleEntity } from "../lib/office/sample";
import type { Assignment } from "../lib/command/model";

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
    assert.equal(containsSensitiveLeak(snapshot), false);
    assert.equal(containsCoordinateLeak(snapshot), false);
    assert.equal(visibleTextHasRawId(JSON.stringify(snapshot)), false);
    assert.equal(inspectSampleEntity("sample:job:metro").title, "Metro Tower");
  });
});
