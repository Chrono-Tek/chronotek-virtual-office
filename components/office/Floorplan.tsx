"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { todayGroupLabel } from "@/lib/office/floor";
import type { JobOffice, OfficeSnapshot, TravelRider, WingSummary } from "@/lib/office/types";

type Props = {
  snapshot: OfficeSnapshot;
  offices: JobOffice[];
  wingKey: string;
  overview: boolean;
  layoutKey: string;
  highlightKey: string | null;
  selectedKey: string | null;
  shimmer?: boolean;
  onEnterWing: (key: string) => void;
  onSelect: (key: string) => void;
};

type Arrow = { id: string; d: string };

const GROUP_ORDER = ["Missed & Active Now", "Upcoming Today", "Completed Today"] as const;

function curve(from: DOMRect, to: DOMRect, stage: DOMRect): string {
  const x1 = from.left - stage.left;
  const y1 = from.top + from.height / 2 - stage.top;
  const x2 = to.left + to.width * 0.72 - stage.left;
  const y2 = to.top + to.height * 0.35 - stage.top;
  const cx = Math.max(x2 + 24, (x1 + x2) / 2);
  const cy = Math.min(y1, y2) - 28;
  return `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`;
}

function wingHasTodayJobs(wing: WingSummary, offices: JobOffice[]): boolean {
  if (wing.key === "wing:unassigned") return offices.some((office) => office.teamKeys.length === 0);
  return offices.some((office) => office.teamKeys.includes(wing.key));
}

export function Floorplan({
  snapshot,
  offices,
  wingKey,
  overview,
  layoutKey,
  highlightKey,
  selectedKey,
  shimmer = false,
  onEnterWing,
  onSelect,
}: Props) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const destinationKeys = useMemo(
    () => new Set(snapshot.travelFleet.map((rider) => rider.destinationOfficeKey).filter((key): key is string => Boolean(key))),
    [snapshot.travelFleet],
  );

  const wings = useMemo(() => {
    const scoped = wingKey === "all" ? snapshot.teams : snapshot.teams.filter((team) => team.key === wingKey);
    return scoped
      .filter((wing) => wingHasTodayJobs(wing, snapshot.offices) || wing.key === wingKey)
      .map((wing) => {
        const wingOffices =
          wing.key === "wing:unassigned"
            ? offices.filter((office) => office.teamKeys.length === 0)
            : offices.filter((office) => office.teamKeys.includes(wing.key));
        return {
          ...wing,
          officeCount: wingOffices.length,
          onSite: wingOffices.reduce((sum, office) => sum + office.crew.length, 0),
        };
      })
      .filter((wing) => wing.officeCount > 0 || wing.key === wingKey);
  }, [snapshot.teams, snapshot.offices, wingKey, offices]);

  const groupedOffices = useMemo(() => {
    return GROUP_ORDER.map((label) => ({
      label,
      offices: offices.filter((office) => todayGroupLabel(office) === label),
    })).filter((group) => group.offices.length > 0);
  }, [offices]);

  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const draw = () => {
      const nextStage = stageRef.current;
      if (!nextStage) return;
      const stageBox = nextStage.getBoundingClientRect();
      const next: Arrow[] = [];
      for (const rider of snapshot.travelFleet) {
        const from = nextStage.querySelector(`[data-fleet="${rider.key}"]`);
        if (!rider.destinationOfficeKey || !offices.some((office) => office.key === rider.destinationOfficeKey)) continue;
        const dest = nextStage.querySelector(`#office-${CSS.escape(rider.destinationOfficeKey)}`);
        if (!from || !dest) continue;
        next.push({
          id: rider.key,
          d: curve(from.getBoundingClientRect(), dest.getBoundingClientRect(), stageBox),
        });
      }
      setArrows(next);
    };
    draw();
    window.addEventListener("resize", draw);
    const timer = window.setTimeout(draw, 80);
    return () => {
      window.removeEventListener("resize", draw);
      window.clearTimeout(timer);
    };
  }, [snapshot.travelFleet, offices, overview, wingKey, layoutKey]);

  return (
    <div className={`floorplan ${shimmer ? "rebinding" : ""}`} ref={stageRef}>
      <svg className="fleet-arrows" aria-hidden="true">
        <defs>
          <marker id="cyan-arrow" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
            <path d="M0,0 L8,4 L0,8 Z" fill="#67e8f9" />
          </marker>
        </defs>
        {arrows.map((arrow) => (
          <path key={arrow.id} d={arrow.d} className="fleet-arrow" markerEnd="url(#cyan-arrow)" />
        ))}
      </svg>

      <section className="job-floor">
        {overview ? (
          <div className="wing-strip">
            {wings.map((wing) => (
              <button
                key={wing.key}
                type="button"
                className={`wing-chip ${wing.alerts ? "alert" : ""}`}
                data-wing-name={wing.name}
                onClick={() => onEnterWing(wing.key)}
              >
                <strong>{wing.name}</strong>
                <span>
                  {wing.officeCount} today · {wing.onSite} on site
                </span>
              </button>
            ))}
          </div>
        ) : null}

        {groupedOffices.map((group) => (
          <section key={group.label} className="today-group">
            <header className="today-group-label">{group.label}</header>
            <div className="room-grid">
              {group.offices.map((office) => (
                <OfficeRoom
                  key={office.key}
                  office={office}
                  highlighted={highlightKey === office.key}
                  selected={selectedKey === office.key}
                  destination={destinationKeys.has(office.key)}
                  onSelect={onSelect}
                />
              ))}
            </div>
          </section>
        ))}
        {offices.length === 0 ? <p className="muted">No job offices match this Today filter.</p> : null}

      </section>

      <aside className="side-zones" data-tour="zones">
        <section className="zone fleet" id="zone-fleet">
          <header>Travel Fleet Bay</header>
          {snapshot.travelFleet.map((rider) => (
            <FleetCard key={rider.key} rider={rider} onSelect={onSelect} />
          ))}
          {snapshot.travelFleet.length === 0 ? <p className="muted">No one in transit.</p> : null}
        </section>
        <section className="zone break" id="zone-break">
          <header>Break Room</header>
          {snapshot.breakRoom.map((guest) => (
            <button key={guest.key} type="button" className="zone-person" onClick={() => onSelect(guest.key)}>
              <strong>{guest.name}</strong>
              <span>
                {guest.kindLabel} · {guest.elapsedLabel}
              </span>
            </button>
          ))}
          {snapshot.breakRoom.length === 0 ? <p className="muted">Break room is empty.</p> : null}
        </section>
        <section className="zone lobby" id="zone-lobby">
          <header>Lobby / On-Deck</header>
          {snapshot.lobby.map((guest) => (
            <button key={guest.key} type="button" className="zone-person" onClick={() => onSelect(guest.key)}>
              <strong>{guest.name}</strong>
              <span>{guest.countdownLabel}</span>
              <span>{guest.officeName}</span>
            </button>
          ))}
          {snapshot.lobby.length === 0 ? <p className="muted">No one starting in the next hour.</p> : null}
        </section>
        <section className="zone drift" id="zone-drift">
          <header>Off-Site / GPS Drift</header>
          {snapshot.drift.map((guest) => (
            <button
              key={guest.key}
              type="button"
              className="zone-person"
              onClick={() => onSelect(guest.officeKey ?? guest.key)}
            >
              <strong>{guest.name}</strong>
              <span>
                {guest.flag} · {guest.siteName}
              </span>
            </button>
          ))}
          {snapshot.drift.length === 0 ? <p className="muted">Everyone on clock is inside the fence.</p> : null}
        </section>
      </aside>
    </div>
  );
}

function OfficeRoom({
  office,
  highlighted,
  selected,
  destination,
  onSelect,
}: {
  office: JobOffice;
  highlighted: boolean;
  selected: boolean;
  destination: boolean;
  onSelect: (key: string) => void;
}) {
  const openCliff = office.missedLabel === "*Open Schedule" || office.missedLabel === "*Any Employee";
  return (
    <article
      id={`office-${office.key}`}
      className={`office-room tone-${office.tone} ${highlighted ? "hot" : ""} ${selected ? "selected" : ""} ${
        destination ? "destination" : ""
      } ${office.tone === "completed" ? "done" : ""}`}
      data-wing-name={office.teamNames[0] ?? ""}
    >
      <span className="iso-base" aria-hidden="true" />
      <button type="button" className="room-hit" onClick={() => onSelect(office.key)}>
        <span className="room-topline">
          <span className="room-label">{office.displayName}</span>
          {office.teamNames[0] ? <span className="room-wing">{office.teamNames[0]}</span> : null}
        </span>
        {office.missed ? <span className="alert-bang">{openCliff ? "X" : "!"}</span> : null}
        {office.tone === "completed" ? <span className="done-badge">✓</span> : null}
        {office.upcoming ? (
          <span className="clock-badge">
            <i className="clock-icon" />
            {office.upcoming.nextTimeLabel}
            {office.upcoming.count > 1 ? ` · ${office.upcoming.count}` : ""}
          </span>
        ) : null}
        <span className="office-interior" aria-hidden="true">
          <span className="office-window" />
          <span className="office-desks">
            <span className="office-desk">
              <span className="office-monitor" />
            </span>
            <span className="office-desk">
              <span className="office-monitor" />
            </span>
          </span>
          <span className="office-workers">
            {office.crew.map((person) => (
              <span
                key={person.key}
                className={`worker-figure ${person.overtime || person.zombie ? "ring" : ""}`}
              >
                <i className="worker-head" />
                <i className="worker-body" />
              </span>
            ))}
            {office.crew.length === 0 && office.tone === "upcoming" ? <span className="empty-desk-note">Waiting</span> : null}
          </span>
        </span>
        <span className="crew-row">
          {office.crew.map((person) => (
            <span
              key={person.key}
              className={`avatar ${person.overtime || person.zombie ? "ring" : ""}`}
              title={`${person.name} · ${person.clockInLabel ?? "On clock"} · ${person.durationLabel ?? ""}`}
              onClick={(event) => {
                event.stopPropagation();
                onSelect(person.key);
              }}
            >
              <b>{person.name.slice(0, 1)}</b>
              <small>{person.name.split(" ")[0]}</small>
            </span>
          ))}
        </span>
        {office.missedLabel ? <span className="missed-label">{office.missedLabel}</span> : null}
        {office.completedLabel ? <span className="completed-label">{office.completedLabel}</span> : null}
      </button>
    </article>
  );
}

function FleetCard({ rider, onSelect }: { rider: TravelRider; onSelect: (key: string) => void }) {
  return (
    <button type="button" className="fleet-card" data-fleet={rider.key} onClick={() => onSelect(rider.key)}>
      <span className="truck" aria-hidden="true" />
      <span>
        <strong>{rider.name}</strong>
        <em>En route to {rider.destinationName}</em>
        <small>
          {rider.elapsedLabel}
          {rider.etaLabel ? ` · ${rider.etaLabel}` : ""}
        </small>
      </span>
      <span className="fleet-dir" aria-hidden="true">
        →
      </span>
    </button>
  );
}
