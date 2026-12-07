"use client";

export type BarTone = "blue" | "green" | "amber" | "red" | "slate";
export type BarDatum = { label: string; value: number; tone?: BarTone; hint?: string };

/** Simple responsive bar chart. Values are read out through the aria-label for screen readers. */
export default function BarChart({ bars, ariaLabel, emptyText = "Nothing to chart yet." }: { bars: BarDatum[]; ariaLabel: string; emptyText?: string }) {
  if (!bars.length) return <div className="empty-state">{emptyText}</div>;
  const max = Math.max(1, ...bars.map(b => b.value));
  return (
    <div className="kbar-chart" role="img" aria-label={`${ariaLabel}: ${bars.map(b => `${b.label} ${b.value}`).join(", ")}`}>
      {bars.map(b => (
        <div className="kbar-col" key={b.label} title={b.hint ?? `${b.label}: ${b.value}`}>
          <span className="kbar-value">{b.value}</span>
          <div className="kbar-track">
            <div className={`kbar-fill ${b.tone ?? "blue"}`} style={{ height: `${b.value > 0 ? Math.max(4, (b.value / max) * 100) : 0}%` }} />
          </div>
          <span className="kbar-label">{b.label}</span>
        </div>
      ))}
    </div>
  );
}
