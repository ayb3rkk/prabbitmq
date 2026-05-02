import type { ReactNode } from "react";

export type PillKind = "default" | "ok" | "warn" | "crit" | "ai" | "info";

interface Props {
  kind?: PillKind;
  children: ReactNode;
  withDot?: boolean;
}

export const Pill = ({ kind = "default", children, withDot }: Props) => (
  <span className={`pill ${kind === "default" ? "" : kind}`}>
    {withDot && <span className="dot" />}
    {children}
  </span>
);
