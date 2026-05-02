import type { Health } from "@/lib/types";

interface Props {
  health?: Health;
}

// Maps the Queue.health values ("ok" / "warn" / "critical") to the CSS
// classes (.ok / .warn / .crit). Keeps the hop in one place.
const cls = (h: Health | undefined): string => {
  if (h === "critical") return "crit";
  if (h === "warn") return "warn";
  return "ok";
};

export const HealthDot = ({ health }: Props) => (
  <span className={`health-dot ${cls(health)}`} />
);
