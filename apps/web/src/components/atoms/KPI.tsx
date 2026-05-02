import type { ReactNode } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Sparkline } from "./Sparkline";

interface Props {
  label: ReactNode;
  value: ReactNode;
  suffix?: ReactNode;
  delta?: ReactNode;
  deltaKind?: "up" | "down" | "flat";
  spark?: number[];
  sparkColor?: string;
}

export const KPI = ({
  label,
  value,
  suffix,
  delta,
  deltaKind = "flat",
  spark,
  sparkColor = "var(--accent)",
}: Props) => (
  <div className="kpi">
    <div className="kpi-label">{label}</div>
    <div className="kpi-value">
      {value}
      {suffix != null && <span className="kpi-value-suffix">{suffix}</span>}
    </div>
    {delta && (
      <div className={`kpi-delta ${deltaKind}`}>
        {deltaKind === "up" && <ArrowUp size={11} />}
        {deltaKind === "down" && <ArrowDown size={11} />}
        {delta}
      </div>
    )}
    {spark && spark.length > 0 && (
      <div className="kpi-spark">
        <Sparkline data={spark} width={300} height={36} color={sparkColor} />
      </div>
    )}
  </div>
);
