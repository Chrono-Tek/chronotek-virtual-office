import type { InspectorDetail, OfficeSnapshot } from "./types";

const SAMPLE_NOW = "sample-now";

export function isSampleKey(key: string | null | undefined): boolean {
  return Boolean(key && key.startsWith("sample:"));
}

export function buildSampleSnapshot(now = new Date()): OfficeSnapshot {
  const timeZone = "America/New_York";
  const clock = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZoneName: "short",
  }).format(now);

  return {
    sample: true,
    generatedAtUtc: now.toISOString(),
    workdayDate: now.toISOString().slice(0, 10),
    sync: {
      status: "sample",
      label: `Sample · ${clock}`,
      timeZone,
      retryAfterSeconds: null,
    },
    profile: {
      operatorName: "Sample Supervisor",
      companyName: "Chronotek Demo Co",
      regionName: "Metro Region",
      timeZone,
      role: "Supervisor",
    },
    capabilities: ["sample"],
    canReadRegions: false,
    canSwitchRegion: false,
    teams: [
      {
        key: "sample:team:facilities",
        name: "Facilities",
        onSite: 4,
        alerts: 0,
        officeCount: 2,
        crewPreview: ["Ava Chen", "Luis Ortega"],
      },
      {
        key: "sample:team:metro",
        name: "Metro Crew",
        onSite: 0,
        alerts: 2,
        officeCount: 2,
        crewPreview: [],
      },
      {
        key: "sample:team:harbor",
        name: "Harbor",
        onSite: 1,
        alerts: 1,
        officeCount: 2,
        crewPreview: ["Mina Patel"],
      },
    ],
    regions: [],
    payPeriod: { label: "Pay period ends Fri, Dec 26", remaining: "1d 8h left" },
    kpis: {
      activeJobs: 6,
      onSite: 5,
      inTransit: 3,
      onBreak: 2,
      alerts: 4,
    },
    offices: [
      {
        key: "sample:job:riverside",
        displayName: "Riverside Medical",
        teamKeys: ["sample:team:facilities"],
        teamNames: ["Facilities"],
        tone: "healthy",
        activeToday: true,
        crew: [
          {
            key: "sample:shift:ava",
            name: "Ava Chen",
            clockInLabel: "7:58 AM",
            durationLabel: "4h 12m",
            overtime: false,
            zombie: false,
          },
          {
            key: "sample:shift:luis",
            name: "Luis Ortega",
            clockInLabel: "8:04 AM",
            durationLabel: "4h 6m",
            overtime: false,
            zombie: false,
          },
        ],
        upcoming: null,
        missed: false,
        missedLabel: null,
        completedCount: 0,
        completedLabel: null,
      },
      {
        key: "sample:job:oakridge",
        displayName: "Oakridge Plaza",
        teamKeys: ["sample:team:facilities"],
        teamNames: ["Facilities"],
        tone: "healthy",
        activeToday: true,
        crew: [
          {
            key: "sample:shift:jordan",
            name: "Jordan Hale",
            clockInLabel: "8:10 AM",
            durationLabel: "4h",
            overtime: true,
            zombie: false,
          },
          {
            key: "sample:shift:sam",
            name: "Samira Cole",
            clockInLabel: "8:02 AM",
            durationLabel: "4h 8m",
            overtime: false,
            zombie: false,
          },
        ],
        upcoming: null,
        missed: false,
        missedLabel: null,
        completedCount: 0,
        completedLabel: null,
      },
      {
        key: "sample:job:metro",
        displayName: "Metro Tower",
        teamKeys: ["sample:team:metro"],
        teamNames: ["Metro Crew"],
        tone: "missed",
        activeToday: true,
        crew: [],
        upcoming: null,
        missed: true,
        missedLabel: "Missed shift · 9:15 AM",
        completedCount: 0,
        completedLabel: null,
      },
      {
        key: "sample:job:northview",
        displayName: "Northview Clinic",
        teamKeys: ["sample:team:metro"],
        teamNames: ["Metro Crew"],
        tone: "upcoming",
        activeToday: true,
        crew: [],
        upcoming: { nextTimeLabel: "10:00 AM", count: 1 },
        missed: false,
        missedLabel: null,
        completedCount: 0,
        completedLabel: null,
      },
      {
        key: "sample:job:harbor",
        displayName: "Harbor Depot",
        teamKeys: ["sample:team:harbor"],
        teamNames: ["Harbor"],
        tone: "healthy",
        activeToday: true,
        crew: [
          {
            key: "sample:shift:mina",
            name: "Mina Patel",
            clockInLabel: "6:40 AM",
            durationLabel: "12h 18m",
            overtime: true,
            zombie: true,
          },
        ],
        upcoming: null,
        missed: false,
        missedLabel: null,
        completedCount: 0,
        completedLabel: null,
      },
      {
        key: "sample:job:lakeside",
        displayName: "Lakeside Warehouse",
        teamKeys: ["sample:team:harbor"],
        teamNames: ["Harbor"],
        tone: "completed",
        activeToday: true,
        crew: [],
        upcoming: null,
        missed: false,
        missedLabel: null,
        completedCount: 2,
        completedLabel: "2 shifts done · last out 2:15 PM",
      },
    ],
    travelFleet: [
      {
        key: "sample:travel:diego",
        name: "Diego Ramos",
        destinationName: "Oakridge Plaza",
        destinationOfficeKey: "sample:job:oakridge",
        destinationWingName: "Facilities",
        elapsedLabel: "12m",
        etaLabel: "2 min",
      },
      {
        key: "sample:travel:keisha",
        name: "Keisha Ward",
        destinationName: "Riverside Medical",
        destinationOfficeKey: "sample:job:riverside",
        destinationWingName: "Facilities",
        elapsedLabel: "8m",
        etaLabel: "4 min",
      },
      {
        key: "sample:travel:omar",
        name: "Omar Singh",
        destinationName: "Harbor Depot",
        destinationOfficeKey: "sample:job:harbor",
        destinationWingName: "Harbor",
        elapsedLabel: "18m",
        etaLabel: "5 min",
      },
    ],
    breakRoom: [
      {
        key: "sample:break:priya",
        name: "Priya Shah",
        kindLabel: "Meal break",
        elapsedLabel: "18m",
        officeName: "Metro Tower",
      },
      {
        key: "sample:break:noah",
        name: "Noah Brooks",
        kindLabel: "Rest break",
        elapsedLabel: "7m",
        officeName: "Northview Clinic",
      },
    ],
    lobby: [
      {
        key: "sample:lobby:elena",
        name: "Elena Voss",
        countdownLabel: "Starts in 25m · 1:00 PM",
        officeName: "Northview Clinic",
        officeKey: "sample:job:northview",
      },
      {
        key: "sample:lobby:chris",
        name: "Chris Adeyemi",
        countdownLabel: "Starts in 48m · 1:23 PM",
        officeName: "Riverside Medical",
        officeKey: "sample:job:riverside",
      },
    ],
    drift: [
      {
        key: "sample:drift:harper",
        name: "Harper Quinn",
        siteName: "Oakridge Plaza",
        officeKey: "sample:job:oakridge",
        flag: "Not At Jobsite",
      },
      {
        key: "sample:drift:ben",
        name: "Benito Cruz",
        siteName: "Harbor Depot",
        officeKey: "sample:job:harbor",
        flag: "Left Jobsite",
      },
    ],
    actionQueue: [
      {
        key: "sample:alert:metro",
        severity: "critical",
        title: "Missed shift",
        detail: "Metro Tower still has no one on the clock for the 9:15 AM start.",
        personName: null,
        siteName: "Metro Tower",
        impact: "Coverage gap",
        targetKey: "sample:job:metro",
        targetOfficeKey: "sample:job:metro",
        targetZone: null,
        bench: [{ name: "Elena Voss", distanceLabel: "On deck", reason: "Lobby, same team" }],
      },
      {
        key: "sample:alert:harbor",
        severity: "critical",
        title: "Probable forgotten clock-out",
        detail: "Mina Patel is still on the clock at Harbor Depot.",
        personName: "Mina Patel",
        siteName: "Harbor Depot",
        impact: "Open more than 12h",
        targetKey: "sample:shift:mina",
        targetOfficeKey: "sample:job:harbor",
        targetZone: null,
        bench: [],
      },
      {
        key: "sample:alert:drift",
        severity: "warning",
        title: "Off-site clock-in",
        detail: "Harper Quinn is clocked in and flagged outside Oakridge Plaza.",
        personName: "Harper Quinn",
        siteName: "Oakridge Plaza",
        impact: "Not At Jobsite",
        targetKey: "sample:drift:harper",
        targetOfficeKey: "sample:job:oakridge",
        targetZone: "drift",
        bench: [],
      },
      {
        key: "sample:alert:northview",
        severity: "coverage",
        title: "Upcoming shift today",
        detail: "Northview Clinic has a 10:00 AM start still waiting on the clock.",
        personName: null,
        siteName: "Northview Clinic",
        impact: "1 scheduled",
        targetKey: "sample:job:northview",
        targetOfficeKey: "sample:job:northview",
        targetZone: null,
        bench: [],
      },
      {
        key: "sample:alert:cac",
        severity: "cac",
        title: "Break compliance review",
        detail: "Priya Shah has a California break-compliance item waiting in the Action Queue.",
        personName: "Priya Shah",
        siteName: "Metro Tower",
        impact: "Review",
        targetKey: "sample:alert:cac",
        targetOfficeKey: "sample:job:metro",
        targetZone: null,
        bench: [],
      },
    ],
    timeline: [
      {
        key: "sample:shift:ava",
        label: "Ava Chen · Riverside Medical",
        atUtc: new Date(now.getTime() - 4 * 60 * 60_000).toISOString(),
        kind: "work",
      },
      {
        key: "sample:shift:luis",
        label: "Luis Ortega · Riverside Medical",
        atUtc: new Date(now.getTime() - 3.5 * 60 * 60_000).toISOString(),
        kind: "work",
      },
      {
        key: "sample:shift:jordan",
        label: "Jordan Hale · Oakridge Plaza",
        atUtc: new Date(now.getTime() - 3 * 60 * 60_000).toISOString(),
        kind: "work",
      },
      {
        key: "sample:shift:sam",
        label: "Samira Cole · Oakridge Plaza",
        atUtc: new Date(now.getTime() - 3.2 * 60 * 60_000).toISOString(),
        kind: "work",
      },
      {
        key: "sample:shift:mina",
        label: "Mina Patel · Harbor Depot",
        atUtc: new Date(now.getTime() - 5 * 60 * 60_000).toISOString(),
        kind: "work",
      },
      {
        key: "sample:travel:diego",
        label: "Diego Ramos · Travel to Oakridge Plaza",
        atUtc: new Date(now.getTime() - 12 * 60_000).toISOString(),
        kind: "travel",
      },
      {
        key: "sample:break:priya",
        label: "Priya Shah · Meal break",
        atUtc: new Date(now.getTime() - 18 * 60_000).toISOString(),
        kind: "break",
      },
    ],
    cache: [],
    warnings: [],
    footer: "Sample operations view — sign in for live Chronotek data. Not certified payroll.",
  };
}

export function inspectSampleEntity(targetKey: string): InspectorDetail {
  const snapshot = buildSampleSnapshot();
  const office = snapshot.offices.find((item) => item.key === targetKey);
  if (office) {
    return {
      title: office.displayName,
      kind: "Job Office",
      siteName: office.displayName,
      status: office.missed
        ? "Missed shift"
        : office.crew.length
          ? "Staffed"
          : office.upcoming
            ? "Upcoming"
            : office.tone === "completed"
              ? "Completed today"
              : "Quiet",
      statusTone: office.missed ? "warning" : office.crew.length ? "live" : office.tone === "completed" ? "calm" : "coverage",
      lines: [
        office.teamNames.length ? `Wing ${office.teamNames.join(", ")}` : "Unassigned wing",
        office.crew.length ? `${office.crew.length} on site` : "No one on the clock",
        office.upcoming ? `Next shift ${office.upcoming.nextTimeLabel}` : null,
        office.missedLabel,
        office.completedLabel,
        "This office is rendered from the job name, including sites with no map pin.",
      ].filter((line): line is string => Boolean(line)),
    };
  }

  const person =
    snapshot.offices.flatMap((item) => item.crew).find((item) => item.key === targetKey) ??
    null;
  if (person) {
    const home = snapshot.offices.find((item) => item.crew.some((crew) => crew.key === person.key));
    return {
      title: person.name,
      kind: "Shift",
      siteName: home?.displayName,
      status: person.zombie ? "Forgotten clock-out" : "On the Clock",
      statusTone: person.zombie ? "warning" : "live",
      clockIn: person.clockInLabel,
      liveDuration: person.durationLabel,
      lines: [
        person.overtime ? "Overtime ring is active" : "Shift is running inside the scheduled window",
        person.zombie ? "Still open well past the scheduled end" : null,
      ].filter((line): line is string => Boolean(line)),
    };
  }

  const rider = snapshot.travelFleet.find((item) => item.key === targetKey);
  if (rider) {
    return {
      title: rider.name,
      kind: "Travel",
      siteName: rider.destinationName,
      status: "In Transit",
      statusTone: "live",
      liveDuration: rider.elapsedLabel,
      lines: [`Destination ${rider.destinationName}`, rider.etaLabel ? `ETA ${rider.etaLabel}` : "ETA unavailable"],
    };
  }

  const guest = snapshot.breakRoom.find((item) => item.key === targetKey);
  if (guest) {
    return {
      title: guest.name,
      kind: "Break Room",
      siteName: guest.officeName ?? undefined,
      status: guest.kindLabel,
      liveDuration: guest.elapsedLabel,
      lines: [`${guest.kindLabel} · ${guest.elapsedLabel} elapsed`],
    };
  }

  const lobby = snapshot.lobby.find((item) => item.key === targetKey);
  if (lobby) {
    return {
      title: lobby.name,
      kind: "Lobby",
      siteName: lobby.officeName,
      status: "On deck",
      scheduled: lobby.countdownLabel,
      lines: [lobby.countdownLabel, `Reporting to ${lobby.officeName}`],
    };
  }

  const drift = snapshot.drift.find((item) => item.key === targetKey);
  if (drift) {
    return {
      title: drift.name,
      kind: "Off-Site",
      siteName: drift.siteName,
      status: drift.flag,
      statusTone: "warning",
      lines: [`Clocked in, flagged ${drift.flag}`, `Home office ${drift.siteName}`],
    };
  }

  const alert = snapshot.actionQueue.find((item) => item.key === targetKey);
  if (alert) {
    return {
      title: alert.title,
      kind: "Action",
      siteName: alert.siteName ?? undefined,
      status: alert.severity,
      lines: [alert.detail, alert.impact].filter((line): line is string => Boolean(line)),
      bench: alert.bench,
    };
  }

  void SAMPLE_NOW;
  return { title: "Sample detail", kind: "Detail", lines: ["That sample selection is no longer on the floor."] };
}
