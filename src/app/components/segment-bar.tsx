const segmentCount = 6;

/** Show six visual segments while exposing the actual completion count and maximum to assistive technology. */
export function SegmentBar({ label, value, max, tone = "indigo" }: {
  label: string;
  value: number;
  max: number;
  tone?: "indigo" | "emerald";
}) {
  const completedSegments = value / max * segmentCount;
  return <div className="grid grid-cols-6 gap-1.5" role="progressbar" aria-label={label}
    aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}>
    {Array.from({ length: segmentCount }, (_, index) => {
      const fill = Math.min(1, Math.max(0, completedSegments - index)) * 100;
      return <span key={index} aria-hidden="true" className="h-2.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
        <span className={`block h-full rounded-full ${tone === "emerald" ? "bg-emerald-500" : "bg-indigo-500"}`} style={{ width: `${fill}%` }} />
      </span>;
    })}
  </div>;
}

/** Present the required-practice count and its six-segment indicator together. */
export function RequiredPracticeProgress({ completed, required }: { completed: number; required: number }) {
  return <div className="grid max-w-lg gap-2">
    <p><strong className="text-3xl font-bold tabular-nums">{completed}</strong> of {required} required practice completions</p>
    <SegmentBar label="Required Practice Completions" value={completed} max={required} />
  </div>;
}
