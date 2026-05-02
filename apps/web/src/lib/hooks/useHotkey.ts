import { useEffect } from "react";

interface Opts {
  combo: string; // e.g. "mod+k", "esc"
  onTrigger: (e: KeyboardEvent) => void;
  enabled?: boolean;
}

const matches = (e: KeyboardEvent, combo: string): boolean => {
  const parts = combo.toLowerCase().split("+");
  const key = parts[parts.length - 1];
  const needMod = parts.includes("mod") || parts.includes("cmd") || parts.includes("ctrl");
  const needShift = parts.includes("shift");
  const hasMod = e.metaKey || e.ctrlKey;
  if (needMod !== hasMod) return false;
  if (needShift !== e.shiftKey) return false;
  if (key === "esc") return e.key === "Escape";
  return e.key.toLowerCase() === key;
};

export const useHotkey = ({ combo, onTrigger, enabled = true }: Opts): void => {
  useEffect(() => {
    if (!enabled) return;
    const handler = (e: KeyboardEvent) => {
      if (matches(e, combo)) {
        e.preventDefault();
        onTrigger(e);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [combo, onTrigger, enabled]);
};
