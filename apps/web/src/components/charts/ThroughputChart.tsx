interface Props {
  publish: number[];
  deliver: number[];
}

export const ThroughputChart = ({ publish, deliver }: Props) => {
  const W = 720;
  const H = 160;
  const PAD = 8;
  const max = Math.max(...publish, ...deliver, 1);
  const len = publish.length || deliver.length;
  if (len < 2) return <div className="empty">No throughput samples yet.</div>;
  const stepX = (W - PAD * 2) / (len - 1);
  const toPath = (data: number[]): string =>
    data
      .map((v, i) => {
        const x = PAD + i * stepX;
        const y = H - PAD - (v / max) * (H - PAD * 2);
        return i === 0 ? `M${x},${y}` : `L${x},${y}`;
      })
      .join(" ");
  const pubD = toPath(publish);
  const delD = toPath(deliver);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="none">
      {[0.25, 0.5, 0.75].map((g) => (
        <line
          key={g}
          x1={PAD}
          x2={W - PAD}
          y1={H - PAD - g * (H - PAD * 2)}
          y2={H - PAD - g * (H - PAD * 2)}
          stroke="var(--line-soft)"
          strokeWidth="1"
          strokeDasharray="2 4"
        />
      ))}
      <path
        d={`${pubD} L${W - PAD},${H - PAD} L${PAD},${H - PAD} Z`}
        fill="var(--accent)"
        fillOpacity="0.10"
      />
      <path d={pubD} stroke="var(--accent)" strokeWidth="1.5" fill="none" />
      <path d={delD} stroke="var(--ok)" strokeWidth="1.5" fill="none" />
    </svg>
  );
};
