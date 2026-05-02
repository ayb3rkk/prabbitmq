import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type Theme = "dark" | "light";
export type Accent = "amber" | "cyan" | "violet" | "lime";
export type Density = "compact" | "comfortable" | "spacious";

export interface Tweaks {
  theme: Theme;
  accent: Accent;
  density: Density;
  showCortex: boolean;
}

const DEFAULTS: Tweaks = {
  theme: "dark",
  accent: "amber",
  density: "comfortable",
  showCortex: true,
};

const KEY = "prabbitmq.tweaks.v1";

// Accent OKLCH map. Mirrors the design's swatch table — dark and light each
// have their own (l, c, h) so accent shifts as theme flips.
const ACCENT_MAP: Record<
  Accent,
  { dark: [number, number, number]; light: [number, number, number] }
> = {
  amber: { dark: [0.78, 0.14, 75], light: [0.62, 0.16, 60] },
  cyan: { dark: [0.78, 0.12, 200], light: [0.58, 0.14, 200] },
  violet: { dark: [0.74, 0.14, 295], light: [0.55, 0.18, 295] },
  lime: { dark: [0.82, 0.16, 130], light: [0.62, 0.18, 135] },
};

const load = (): Tweaks => {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULTS;
    return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    return DEFAULTS;
  }
};

const save = (t: Tweaks) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(t));
  } catch {
    /* private mode etc. */
  }
};

interface Ctx {
  tweaks: Tweaks;
  setTweak: <K extends keyof Tweaks>(k: K, v: Tweaks[K]) => void;
}

const TweaksCtx = createContext<Ctx | null>(null);

export const TweaksProvider = ({ children }: { children: ReactNode }) => {
  const [tweaks, setTweaks] = useState<Tweaks>(() => load());

  const setTweak = useCallback<Ctx["setTweak"]>((k, v) => {
    setTweaks((prev) => {
      const next = { ...prev, [k]: v };
      save(next);
      return next;
    });
  }, []);

  // Apply theme + density via data attributes; accent via CSS vars.
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", tweaks.theme);
    document.documentElement.setAttribute("data-density", tweaks.density);

    const [l, c, h] = ACCENT_MAP[tweaks.accent][tweaks.theme];
    const root = document.documentElement.style;
    root.setProperty("--accent", `oklch(${l} ${c} ${h})`);
    root.setProperty("--accent-soft", `oklch(${l} ${c} ${h} / 0.12)`);
    root.setProperty(
      "--accent-line",
      `oklch(${l} ${c} ${h} / ${tweaks.theme === "light" ? 0.4 : 0.35})`
    );
  }, [tweaks.theme, tweaks.accent, tweaks.density]);

  const value = useMemo(() => ({ tweaks, setTweak }), [tweaks, setTweak]);
  return <TweaksCtx.Provider value={value}>{children}</TweaksCtx.Provider>;
};

export const useTweaks = (): Ctx => {
  const ctx = useContext(TweaksCtx);
  if (!ctx) throw new Error("useTweaks must be used inside <TweaksProvider>");
  return ctx;
};

export const ACCENT_SWATCHES: Array<{ id: Accent; swatch: string }> = [
  { id: "amber", swatch: "oklch(0.78 0.14 75)" },
  { id: "cyan", swatch: "oklch(0.78 0.12 200)" },
  { id: "violet", swatch: "oklch(0.74 0.14 295)" },
  { id: "lime", swatch: "oklch(0.82 0.16 130)" },
];
