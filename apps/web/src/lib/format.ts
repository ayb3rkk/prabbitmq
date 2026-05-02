// Number / rate / duration formatters. Ported from design/ui-atoms.jsx.

export const fmtNum = (n: number | null | undefined): string => {
  if (n == null) return "—";
  if (Math.abs(n) >= 1e9) return (n / 1e9).toFixed(2) + "B";
  if (Math.abs(n) >= 1e6) return (n / 1e6).toFixed(2) + "M";
  if (Math.abs(n) >= 1e4) return (n / 1e3).toFixed(1) + "k";
  if (Math.abs(n) >= 1e3) return n.toLocaleString();
  if (Number.isInteger(n)) return n.toString();
  return n.toFixed(1);
};

export const fmtRate = (n: number | null | undefined): string => fmtNum(n) + "/s";

export const fmtDur = (ms: number | null | undefined): string => {
  if (!ms) return "—";
  const s = ms / 1000;
  if (s < 60) return s.toFixed(0) + "s";
  if (s < 3600) return (s / 60).toFixed(0) + "m";
  if (s < 86400) return (s / 3600).toFixed(1) + "h";
  return (s / 86400).toFixed(1) + "d";
};

export const fmtAge = (timestamp: number | undefined): string => {
  if (!timestamp) return "—";
  const ms = Date.now() - timestamp;
  if (ms < 1000) return "now";
  return fmtDur(ms);
};

export const fmtBytes = (n: number | null | undefined): string => {
  if (n == null) return "—";
  if (n >= 1e9) return (n / 1e9).toFixed(1) + " GB";
  if (n >= 1e6) return (n / 1e6).toFixed(1) + " MB";
  if (n >= 1e3) return (n / 1e3).toFixed(1) + " kB";
  return n + " B";
};
