export const TOUR_DONE_KEY = "cvo_tour_v1_done";
export const QUIET_HINT_KEY = "cvo_quiet_hint_v1";
export const THEME_KEY = "cvo_theme_v1";

export type TourStep = {
  id: "floor" | "queue" | "zones" | "scope";
  title: string;
  body: string;
  targets: string[];
};

export const TOUR_STEPS: TourStep[] = [
  {
    id: "floor",
    title: "Every job is an office",
    body: "Today's offices show people at desks. Staffed rooms glow emerald. Amber clocks mark upcoming shifts. A crimson room with a bold ! or X means a missed shift or an *Open Schedule cliff. Dim rooms with a checkmark finished today. Tap Legend anytime for the full key.",
    targets: ['[data-tour="floor"]', '[data-tour="legend"]'],
  },
  {
    id: "queue",
    title: "Your Action Queue",
    body: "Issues are lined up with the most urgent first. Click any item and the office highlights that room or zone and opens the details.",
    targets: ['[data-tour="queue"]'],
  },
  {
    id: "zones",
    title: "Fleet, breaks, lobby, and drift",
    body: "Travel Fleet Bay shows people on a travel timecard with a cyan arrow to their destination office. Break Room holds only people currently on a meal or rest break. Lobby and the Off-Site bay sit beside the job offices. Slide the workday bar to replay earlier shifts.",
    targets: ['[data-tour="zones"]', '[data-tour="scrubber"]'],
  },
  {
    id: "scope",
    title: "Wings, themes, and help",
    body: "Use the Wing Selector to open Building Overview or a single team floor. Flip Tactile 3D and Pixel HQ anytime. The ? button in the top bar replays this tour.",
    targets: ['[data-tour="scope"]', '[data-tour="help"]'],
  },
];

type ReadableStore = Pick<Storage, "getItem"> | null | undefined;
type WritableStore = Pick<Storage, "setItem" | "removeItem"> | null | undefined;

export function tourIsDone(storage: ReadableStore): boolean {
  try {
    return storage?.getItem(TOUR_DONE_KEY) === "1";
  } catch {
    return false;
  }
}

export function markTourDone(storage: WritableStore): void {
  try {
    storage?.setItem(TOUR_DONE_KEY, "1");
  } catch {
    // Private mode can block storage; the tour can still close for this visit.
  }
}

export function resetTourDone(storage: WritableStore): void {
  try {
    storage?.removeItem(TOUR_DONE_KEY);
  } catch {
    // Ignore storage failures and still relaunch the tour.
  }
}

export function quietHintDismissed(storage: ReadableStore): boolean {
  try {
    return storage?.getItem(QUIET_HINT_KEY) === "1";
  } catch {
    return false;
  }
}

export function dismissQuietHint(storage: WritableStore): void {
  try {
    storage?.setItem(QUIET_HINT_KEY, "1");
  } catch {
    // Session-only dismissal still hides the hint in memory.
  }
}

export type OfficeTheme = "tactile" | "pixel";

export function readTheme(storage: ReadableStore): OfficeTheme {
  try {
    return storage?.getItem(THEME_KEY) === "pixel" ? "pixel" : "tactile";
  } catch {
    return "tactile";
  }
}

export function writeTheme(storage: WritableStore, theme: OfficeTheme): void {
  try {
    storage?.setItem(THEME_KEY, theme);
  } catch {
    // Theme still applies for this visit.
  }
}
