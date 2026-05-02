import { useState } from "react";
import { Settings2, X } from "lucide-react";
import {
  ACCENT_SWATCHES,
  useTweaks,
  type Accent,
  type Density,
  type Theme,
} from "@/lib/tweaks";

const THEMES: Theme[] = ["dark", "light"];
const DENSITIES: Density[] = ["compact", "comfortable", "spacious"];

export const TweaksPanel = () => {
  const { tweaks, setTweak } = useTweaks();
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <button
        type="button"
        className="icon-btn"
        title="Tweaks"
        onClick={() => setOpen(true)}
        style={{
          position: "fixed",
          right: 16,
          bottom: 16,
          width: 36,
          height: 36,
          background: "var(--bg-1)",
          border: "1px solid var(--line)",
          borderRadius: "var(--r-md)",
          boxShadow: "var(--shadow-pop)",
          zIndex: 90,
        }}
      >
        <Settings2 size={16} />
      </button>
    );
  }

  return (
    <div className="tweaks">
      <div className="tweaks-head">
        <b>Tweaks</b>
        <button className="icon-btn" onClick={() => setOpen(false)} title="Close">
          <X size={14} />
        </button>
      </div>
      <div className="tweaks-body">
        <div className="tweaks-section-label">Theme</div>
        <div className="tweaks-row">
          <span>Mode</span>
          <div className="tweaks-seg">
            {THEMES.map((t) => (
              <button
                key={t}
                type="button"
                className={tweaks.theme === t ? "active" : ""}
                onClick={() => setTweak("theme", t)}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
        <div className="tweaks-row">
          <span>Accent</span>
          <div className="tweaks-swatches">
            {ACCENT_SWATCHES.map(({ id, swatch }) => (
              <button
                key={id}
                type="button"
                title={id}
                className={`tweaks-swatch ${tweaks.accent === id ? "active" : ""}`}
                style={{ background: swatch }}
                onClick={() => setTweak("accent", id as Accent)}
              />
            ))}
          </div>
        </div>

        <div className="tweaks-section-label">Layout</div>
        <div className="tweaks-row">
          <span>Density</span>
          <div className="tweaks-seg">
            {DENSITIES.map((d) => (
              <button
                key={d}
                type="button"
                className={tweaks.density === d ? "active" : ""}
                onClick={() => setTweak("density", d)}
              >
                {d}
              </button>
            ))}
          </div>
        </div>
        <div className="tweaks-row">
          <span>Cortex panel</span>
          <button
            type="button"
            className="tweaks-toggle"
            data-on={tweaks.showCortex ? "1" : "0"}
            role="switch"
            aria-checked={tweaks.showCortex}
            onClick={() => setTweak("showCortex", !tweaks.showCortex)}
          >
            <i />
          </button>
        </div>
      </div>
    </div>
  );
};
