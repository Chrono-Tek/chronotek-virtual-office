"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CommandTour } from "@/components/command/CommandTour";
import { Floorplan } from "@/components/office/Floorplan";
import {
  dismissQuietHint,
  markTourDone,
  quietHintDismissed,
  readTheme,
  resetTourDone,
  tourIsDone,
  writeTheme,
  type OfficeTheme,
} from "@/lib/command/tour";
import { formatHourLabel, formatWorkDate } from "@/lib/format";
import { regionalHour } from "@/lib/command/time";
import { matchesTodayFilter, sortTodayOffices } from "@/lib/office/floor";
import type { InspectorDetail, OfficeSnapshot, TodayFilter } from "@/lib/office/types";

type Props = {
  authenticated: boolean;
  onSignIn: () => void;
  onDeviceSignIn: () => void;
  onSignOut: () => void;
};

const LEGEND = [
  { id: "healthy", label: "Active now / staffed", swatch: "emerald" },
  { id: "upcoming", label: "Upcoming today", swatch: "amber" },
  { id: "missed", label: "Missed today / open cliff", swatch: "crimson" },
  { id: "completed", label: "Completed today", swatch: "slate" },
  { id: "overtime", label: "Overtime / zombie ring", swatch: "purple" },
  { id: "travel", label: "Travel Fleet arrow", swatch: "cyan" },
  { id: "drift", label: "Off-site / GPS drift", swatch: "rose" },
];

const TODAY_CHIPS: Array<{ id: TodayFilter; label: string }> = [
  { id: "all", label: "All Today" },
  { id: "active", label: "Active Now" },
  { id: "upcoming", label: "Upcoming" },
  { id: "done", label: "Done Today" },
];

export function OfficeApp({ authenticated, onSignIn, onDeviceSignIn, onSignOut }: Props) {
  const [snapshot, setSnapshot] = useState<OfficeSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [theme, setTheme] = useState<OfficeTheme>("tactile");
  const [wallboard, setWallboard] = useState(false);
  const [wingKey, setWingKey] = useState("all");
  const [todayFilter, setTodayFilter] = useState<TodayFilter>("all");
  const [queueOpen, setQueueOpen] = useState(true);
  const [legendOpen, setLegendOpen] = useState(false);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [highlightKey, setHighlightKey] = useState<string | null>(null);
  const [inspector, setInspector] = useState<InspectorDetail | null>(null);
  const [scrubHour, setScrubHour] = useState<number | null>(null);
  const [tourStep, setTourStep] = useState<number | null>(null);
  const [quietHint, setQuietHint] = useState(false);
  const [loading, setLoading] = useState(true);
  const [rebinding, setRebinding] = useState(false);
  const [loadLabel, setLoadLabel] = useState("Opening today's floor…");
  const tourStarted = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const rebindTimer = useRef<number | null>(null);
  const snapshotRef = useRef<OfficeSnapshot | null>(null);
  snapshotRef.current = snapshot;

  useEffect(() => {
    setTheme(readTheme(window.localStorage));
    document.documentElement.dataset.theme = readTheme(window.localStorage);
  }, []);

  const applyTheme = (next: OfficeTheme) => {
    setTheme(next);
    writeTheme(window.localStorage, next);
    document.documentElement.dataset.theme = next;
  };

  const pulseRebind = (label: string) => {
    setLoadLabel(label);
    setRebinding(true);
    if (rebindTimer.current) window.clearTimeout(rebindTimer.current);
    rebindTimer.current = window.setTimeout(() => setRebinding(false), 320);
  };

  const loadSnapshot = useCallback(async (manual = false) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setLoadLabel(manual || snapshotRef.current ? "Refreshing today's floor…" : "Opening today's floor…");
    try {
      const params = new URLSearchParams();
      if (!authenticated) params.set("sample", "1");
      if (manual) params.set("refresh", "1");
      const query = params.toString() ? `?${params.toString()}` : "";
      const response = await fetch(`/api/command/snapshot${query}`, {
        cache: "no-store",
        signal: controller.signal,
      });
      const body = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok) {
        setError(body.message || "The virtual office could not refresh.");
        return;
      }
      setSnapshot(body as OfficeSnapshot);
      setError(null);
    } catch (caught) {
      if (controller.signal.aborted || (caught instanceof DOMException && caught.name === "AbortError")) return;
      setError("The virtual office could not reach the live BFF.");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [authenticated]);

  useEffect(() => {
    void loadSnapshot();
    const timer = window.setInterval(() => void loadSnapshot(), 45_000);
    return () => {
      window.clearInterval(timer);
      abortRef.current?.abort();
      if (rebindTimer.current) window.clearTimeout(rebindTimer.current);
    };
  }, [loadSnapshot]);

  useEffect(() => {
    if (!snapshot || tourStarted.current || wallboard) return;
    tourStarted.current = true;
    if (!tourIsDone(window.localStorage)) setTourStep(0);
  }, [snapshot, wallboard]);

  useEffect(() => {
    if (!snapshot || tourStep != null || snapshot.kpis.onSite !== 0) {
      setQuietHint(false);
      return;
    }
    setQuietHint(!quietHintDismissed(window.sessionStorage));
  }, [snapshot, tourStep]);

  const openInspector = useCallback(async (targetKey: string) => {
    setSelectedKey(targetKey);
    try {
      const response = await fetch("/api/command/inspect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetKey }),
      });
      const body = (await response.json()) as InspectorDetail;
      setInspector(body);
    } catch {
      setInspector({ error: "Detail could not be loaded." });
    }
  }, []);

  const visibleWings = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.teams.filter((team) => team.officeCount > 0 || team.key === wingKey);
  }, [snapshot, wingKey]);

  const visibleOffices = useMemo(() => {
    if (!snapshot) return [];
    return sortTodayOffices(
      snapshot.offices.filter((office) => {
        if (!matchesTodayFilter(office, todayFilter)) return false;
        if (wingKey === "all") return true;
        if (wingKey === "wing:unassigned") return office.teamKeys.length === 0;
        return office.teamKeys.includes(wingKey);
      }),
    );
  }, [snapshot, todayFilter, wingKey]);

  const replayOffices = useMemo(() => {
    if (scrubHour == null || !snapshot) return visibleOffices;
    return visibleOffices.map((office) => ({
      ...office,
      crew: office.crew.filter((person) => {
        const event = snapshot.timeline.find((item) => item.key === person.key);
        if (!event) return true;
        const hour = regionalHour(snapshot.sync.timeZone, event.atUtc);
        return hour == null || hour <= scrubHour;
      }),
    }));
  }, [visibleOffices, scrubHour, snapshot]);

  const finishTour = () => {
    markTourDone(window.localStorage);
    setTourStep(null);
  };

  const startTour = () => {
    resetTourDone(window.localStorage);
    setWallboard(false);
    setQueueOpen(true);
    setTourStep(0);
  };

  const selectWing = (next: string) => {
    setWingKey(next);
    const name =
      next === "all" ? "Building Overview" : snapshot?.teams.find((team) => team.key === next)?.name ?? "this wing";
    pulseRebind(next === "all" ? "Switching to Building Overview…" : `Switching to ${name}…`);
  };

  const selectTodayFilter = (next: TodayFilter) => {
    setTodayFilter(next);
    const label = TODAY_CHIPS.find((chip) => chip.id === next)?.label ?? "Today";
    pulseRebind(`Showing ${label}…`);
  };

  const showProgress = loading || rebinding;

  if (!snapshot) {
    return (
      <div className="office-boot" data-theme={theme}>
        <div className={`top-progress ${showProgress ? "on" : ""}`} aria-hidden="true" />
        <div className="load-pill" role="status">
          {loadLabel}
        </div>
        <p>Opening the Virtual Office…</p>
      </div>
    );
  }

  return (
    <div className={`office-shell ${wallboard ? "wallboard" : "command"}`} data-theme={theme}>
      <div className={`top-progress ${showProgress ? "on" : ""}`} aria-hidden="true" />
      {showProgress ? (
        <div className="load-pill" role="status">
          {loadLabel}
        </div>
      ) : null}

      <header className="office-top">
        <div className="brand-block">
          <div className="brand-mark">VO</div>
          <div>
            <h1>Chronotek Virtual Office</h1>
            <p>Today&apos;s living offices · Live from the Field</p>
          </div>
        </div>
        <div className="top-controls" data-tour="scope">
          <div className="wing-chips" role="group" aria-label="Wing">
            <button
              type="button"
              className={`pill ${wingKey === "all" ? "on" : ""}`}
              onClick={() => selectWing("all")}
            >
              All Wings
            </button>
            {visibleWings.map((team) => (
              <button
                key={team.key}
                type="button"
                className={`pill ${wingKey === team.key ? "on" : ""}`}
                onClick={() => selectWing(team.key)}
              >
                {team.name}
              </button>
            ))}
          </div>
          {wallboard ? null : (
            <div className="today-chips" role="group" aria-label="Today filter">
              {TODAY_CHIPS.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  className={`pill ${todayFilter === chip.id ? "on" : ""}`}
                  onClick={() => selectTodayFilter(chip.id)}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          )}
          <div className="theme-switch" role="group" aria-label="Theme">
            <button type="button" className={theme === "tactile" ? "on" : ""} onClick={() => applyTheme("tactile")}>
              Tactile 3D
            </button>
            <button type="button" className={theme === "pixel" ? "on" : ""} onClick={() => applyTheme("pixel")}>
              Pixel HQ
            </button>
          </div>
          <button type="button" className={`pill ${wallboard ? "on" : ""}`} onClick={() => setWallboard((value) => !value)}>
            {wallboard ? "Command Mode" : "Wallboard"}
          </button>
          {wallboard ? null : (
            <button type="button" className="icon-btn" data-tour="help" onClick={startTour} aria-label="Replay walkthrough">
              ?
            </button>
          )}
        </div>
        <div className="top-status">
          <span className={`live-dot ${snapshot.sync.status}`}>{snapshot.sync.label}</span>
          {wallboard ? null : (
            <button type="button" className="ghost" onClick={() => void loadSnapshot(true)}>
              Refresh
            </button>
          )}
          {wallboard ? null : authenticated ? (
            <button type="button" className="ghost" onClick={onSignOut}>
              Sign out
            </button>
          ) : (
            <>
              <button type="button" className="cta compact" onClick={onDeviceSignIn}>
                Sign in with Device Code
              </button>
              <button type="button" className="ghost" onClick={onSignIn}>
                More sign-in options
              </button>
            </>
          )}
        </div>
      </header>

      {snapshot.sample && !wallboard ? (
        <div className="sample-banner">
          Sample operations are on the floor so you can explore immediately. Sign in with Device Code for live Chronotek data.
        </div>
      ) : null}
      {error ? <div className="error-banner">{error}</div> : null}

      {wallboard ? (
        <div className="kpi-strip">
          <div><strong>{snapshot.kpis.activeJobs}</strong><span>Today&apos;s Jobs</span></div>
          <div><strong>{snapshot.kpis.onSite}</strong><span>On Site</span></div>
          <div><strong>{snapshot.kpis.inTransit}</strong><span>In Transit</span></div>
          <div><strong>{snapshot.kpis.onBreak}</strong><span>On Break</span></div>
          <div><strong>{snapshot.kpis.alerts}</strong><span>Alerts</span></div>
        </div>
      ) : null}

      <div className="office-body">
        {!wallboard ? (
          <aside className={`action-rail ${queueOpen ? "open" : ""}`} data-tour="queue">
            <button type="button" className="rail-toggle" onClick={() => setQueueOpen((value) => !value)}>
              {queueOpen ? "Hide queue" : "Action Queue"}
            </button>
            {queueOpen ? (
              <div className="queue-list">
                <h2>Action Queue</h2>
                {snapshot.actionQueue.length === 0 ? <p className="muted">No urgent items right now.</p> : null}
                {snapshot.actionQueue.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className={`queue-item ${item.severity}`}
                    onClick={() => {
                      setHighlightKey(item.targetOfficeKey ?? item.targetKey);
                      if (item.targetOfficeKey) {
                        document.getElementById(`office-${item.targetOfficeKey}`)?.scrollIntoView({
                          behavior: "smooth",
                          block: "center",
                        });
                      } else if (item.targetZone) {
                        document.getElementById(`zone-${item.targetZone}`)?.scrollIntoView({
                          behavior: "smooth",
                          block: "center",
                        });
                      }
                      void openInspector(item.targetKey ?? item.key);
                    }}
                  >
                    <strong>{item.title}</strong>
                    <span>{item.siteName ?? item.personName ?? "Operations"}</span>
                    <em>{item.detail}</em>
                  </button>
                ))}
              </div>
            ) : null}
          </aside>
        ) : null}

        <main className={`floor-stage ${rebinding || loading ? "shimmer" : ""}`} data-tour="floor">
          <Floorplan
            snapshot={snapshot}
            offices={replayOffices}
            wingKey={wingKey}
            overview={wingKey === "all"}
            layoutKey={`${wallboard ? "wall" : "command"}-${theme}-${wingKey}-${todayFilter}`}
            highlightKey={highlightKey}
            selectedKey={selectedKey}
            shimmer={rebinding || loading}
            onEnterWing={selectWing}
            onSelect={(key) => void openInspector(key)}
          />
        </main>
      </div>

      {!wallboard ? (
        <footer className="office-foot">
          <div className="scrubber" data-tour="scrubber">
            <span>{formatWorkDate(snapshot.workdayDate, { timeZone: snapshot.sync.timeZone }) ?? "Today"}</span>
            <input
              type="range"
              min={0}
              max={23}
              value={scrubHour ?? 23}
              onChange={(event) => setScrubHour(Number(event.target.value))}
            />
            <strong>{scrubHour == null ? "Live" : formatHourLabel(scrubHour)}</strong>
            <button type="button" className="ghost" onClick={() => setScrubHour(null)}>
              Live
            </button>
          </div>
          {quietHint ? (
            <button
              type="button"
              className="quiet-pill"
              onClick={() => {
                dismissQuietHint(window.sessionStorage);
                setQuietHint(false);
              }}
            >
              Quiet hours · 0 on clock. Slide the workday bar to replay earlier shifts.
            </button>
          ) : null}
          <button type="button" className="pill" data-tour="legend" onClick={() => setLegendOpen((value) => !value)}>
            Legend
          </button>
          <div className="foot-status">
            <span>All Systems Operational</span>
            <span>Voice Comms Active</span>
            <span>Data Secure</span>
            <span>{snapshot.footer}</span>
          </div>
        </footer>
      ) : null}

      {legendOpen && !wallboard ? (
        <div className="legend-card">
          {LEGEND.map((item) => (
            <div key={item.id}>
              <i className={`swatch ${item.swatch}`} />
              {item.label}
            </div>
          ))}
        </div>
      ) : null}

      {inspector ? (
        <aside className="inspector">
          <button type="button" className="signin-close" onClick={() => setInspector(null)}>
            Close
          </button>
          <p className="kicker">{inspector.kind ?? "Detail"}</p>
          <h2>{inspector.title ?? "Inspector"}</h2>
          {inspector.siteName ? <p>{inspector.siteName}</p> : null}
          {inspector.status ? <p className="status-line">{inspector.status}</p> : null}
          {inspector.clockIn ? <p>Clock in {inspector.clockIn}</p> : null}
          {inspector.liveDuration ? <p>On clock {inspector.liveDuration}</p> : null}
          {inspector.scheduled ? <p>{inspector.scheduled}</p> : null}
          {inspector.lines?.map((line) => (
            <p key={line}>{line}</p>
          ))}
          {inspector.bench?.map((candidate) => (
            <p key={candidate.name}>
              {candidate.name} · {candidate.reason}
            </p>
          ))}
          {inspector.error ? <p>{inspector.error}</p> : null}
        </aside>
      ) : null}

      {tourStep != null ? (
        <CommandTour
          step={tourStep}
          onBack={() => setTourStep((step) => Math.max(0, (step ?? 1) - 1))}
          onNext={() => {
            if (tourStep >= 3) finishTour();
            else setTourStep(tourStep + 1);
          }}
          onSkip={finishTour}
        />
      ) : null}
    </div>
  );
}
