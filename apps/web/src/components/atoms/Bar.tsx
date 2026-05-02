interface Props {
  ratio: number;
  height?: number;
  color?: string;
  bg?: string;
  width?: number | string;
}

export const Bar = ({
  ratio,
  height = 4,
  color = "var(--accent)",
  bg = "var(--bg-3)",
  width = 80,
}: Props) => (
  <div
    style={{
      width,
      height,
      background: bg,
      borderRadius: 2,
      overflow: "hidden",
    }}
  >
    <div
      style={{
        width: `${Math.min(100, Math.max(0, ratio * 100))}%`,
        height: "100%",
        background: color,
      }}
    />
  </div>
);
