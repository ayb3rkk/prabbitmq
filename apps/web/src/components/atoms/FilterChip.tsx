import type { ReactNode } from "react";

interface Props {
  active?: boolean;
  count?: number;
  onClick?: () => void;
  children: ReactNode;
}

export const FilterChip = ({ active, count, onClick, children }: Props) => (
  <button
    type="button"
    className={`filter-chip ${active ? "active" : ""}`}
    onClick={onClick}
  >
    {children}
    {count != null && <span style={{ opacity: 0.7 }}>{count}</span>}
  </button>
);
