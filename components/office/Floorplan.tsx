"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { JobOffice, OfficeSnapshot, TravelRider } from "@/lib/office/types";

type Props = {
  snapshot: OfficeSnapshot;
  offices: JobOffice[];
  wingKey: string;
  overview: boolean;
  layoutKey: string;
  highlightKey: string | null;
  selectedKey: string | null;
  onEnterWing: (key: string) => void;
  onSelect: (key: string) => void;
};

type Arrow = { id: string; d: string };

function curve(from: DOMRect, to: DOMRect, stage: DOMRect): string {
  const x1 = from.left - stage.left;
  const y1 = from.top + from.height / 2 - stage.top;
  const x2 = to.left + to.width * 0.72 - stage.left;
  const y2 = to.top + to.height * 0.35 - stage.top;
  const cx = Math.max(x2 + 24, (x1 + x2) / 2);
  const cy = Math.min(y1, y2) - 28;
  return `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`;
}

export function Floorplan({
  snapshot,
  offices,
  wingKey,
  overview,
  layoutKey,
  highlightKey,
  selectedKey,
  onEnterWing,
  onSelect,
}: Props) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [arrows, setArrows] = useState<Arrow[]>([]);

  const wings = useMemo(() => {
    if (wingKey === "all") return snapshot.teams;
    return snapshot.teams.filter((team) => team.key === wingKey);
  }, [snapshot.teams, wingKey]);

  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const stageBox = stage.getBoundingClientRect();
    const next: Arrow[] = [];
    for (const rider of snapshot.travelFleet) {
      const from = stage.querySelector(`[data-fleet="${rider.key}"]`);
      const dest =
        (rider.destinationOfficeKey && stage.querySelector(`#office-${CSS.escape(rider.destinationOfficeKey)}`)) ||
        (rider.destinationWingName &&
          stage.querySelector(`[data-wing-name="${CSS.escape(rider.destinationWingName)}"]`));
      if (!from || !dest) continue;
      next.push({
        id: rider.key,
        d: curve(from.getBoundingClientRect(), dest.getBoundingClientRect(), stageBox),
      });
    }
    setArrows(next);
    const onResize = () => {
      const nextStage = stageRef.current;
      if (!nextStage) return;
      const stageBox = nextStage.getBoundingClientRect();
      const next: Arrow[] = [];
      for (const rider of snapshot.travelFleet) {
        const from = nextStage.querySelector(`[data-fleet="${rider.key}"]`);
        const dest =
          (rider.destinationOfficeKey && nextStage.querySelector(`#office-${CSS.escape(rider.destinationOfficeKey)}`)) ||
          (rider.destinationWingName &&
            nextStage.querySelector(`[data-wing-name="${CSS.escape(rider.destinationWingName)}"]`));
        if (!from || !dest) continue;
        next.push({
          id: rider.key,
          d: curve(from.getBoundingClientRect(), dest.getBoundingClientRect(), stageBox),
        });
      }
      setArrows(next);
    };
    window.addEventListener("resize", onResize);
    const timer = window.setTimeout(onResize, 80);
    return () => {
      window.removeEventListener("resize", onResize);
      window.clearTimeout(timer);
    };
  }, [snapshot.travelFleet, offices, overview, wingKey, layoutKey]);

  return (
    <div className="floorplan" ref={stageRef}>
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
          <div className="wing-grid">
            {wings.map((wing) => (
              <button
                key={wing.key}
                type="button"
                className={`wing-block ${wing.alerts ? "alert" : ""}`}
                data-wing-name={wing.name}
                onClick={() => onEnterWing(wing.key)}
              >
                <span className="wing-kicker">Team Wing</span>
                <strong>{wing.name}</strong>
                <span>
                  {wing.officeCount} rooms · {wing.onSite} on site
                </span>
                {wing.alerts ? <em>{wing.alerts} alerts</em> : <em>On track</em>}
                <span className="wing-crew">{wing.crewPreview.join(" · ") || "No crew on site"}</span>
              </button>
            ))}
          </div>
        ) : (
          <>
            <div className="room-grid">
              {offices.map((office) => (
                <OfficeRoom
                  key={office.key}
                  office={office}
                  highlighted={highlightKey === office.key}
                  selected={selectedKey === office.key}
                  onSelect={onSelect}
                />
              ))}
              {offices.length === 0 ? <p className="muted">No job offices match this filter.</p> : null}
            </div>
            <div className="wing-badges">
              {[
                ...new Map(
                  snapshot.travelFleet
                    .filter(
                      (rider) =>
                        rider.destinationOfficeKey &&
                        !offices.some((office) => office.key === rider.destinationOfficeKey),
                    )
                    .map((rider) => [rider.destinationWingName ?? rider.destinationName, rider]),
                ).values(),
              ].map((rider) => (
                <button
                  key={`badge-${rider.destinationWingName ?? rider.destinationName}`}
                  type="button"
                  className="wing-badge"
                  data-wing-name={rider.destinationWingName ?? rider.destinationName}
                  onClick={() => {
                    const team = snapshot.teams.find((item) => item.name === rider.destinationWingName);
                    if (team) onEnterWing(team.key);
                  }}
                >
                  {rider.destinationWingName ?? rider.destinationName}
                </button>
              ))}
            </div>
          </>
        )}
      </section>

      <aside className="side-zones" data-tour="zones">
        <section className="zone fleet" id="zone-fleet">
          <header>Travel Fleet</header>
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
  onSelect,
}: {
  office: JobOffice;
  highlighted: boolean;
  selected: boolean;
  onSelect: (key: string) => void;
}) {
  return (
    <article
      id={`office-${office.key}`}
      className={`office-room tone-${office.tone} ${highlighted ? "hot" : ""} ${selected ? "selected" : ""}`}
      data-wing-name={office.teamNames[0] ?? ""}
    >
      <span className="iso-base" aria-hidden="true" />
      <button type="button" className="room-hit" onClick={() => onSelect(office.key)}>
        <span className="room-label">{office.displayName}</span>
        {office.missed ? <span className="alert-bang">!</span> : null}
        {office.upcoming ? (
          <span className="clock-badge">
            <i className="clock-icon" />
            {office.upcoming.nextTimeLabel}
            {office.upcoming.count > 1 ? ` · ${office.upcoming.count}` : ""}
          </span>
        ) : null}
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
    </button>
  );
}
