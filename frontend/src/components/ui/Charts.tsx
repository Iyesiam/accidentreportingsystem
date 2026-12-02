import { ChartNoAxesColumn } from "lucide-react";
import { formatNumber } from "@/lib/format";
import { IconCircle } from "./IconCircle";

const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** A round, even axis maximum at or above the data maximum, so the middle tick is a whole number. */
function niceMax(max: number): number {
  if (max <= 4) return 4;
  const step = 10 ** Math.floor(Math.log10(max));
  for (const multiple of [1, 2, 4, 6, 8, 10]) {
    if (multiple * step >= max) return multiple * step;
  }
  return max;
}

/**
 * One series of daily counts as columns. One colour because there is one
 * series; values are read from the axis and from each column's tooltip.
 */
export function DailyColumns({ data, unit, emptyText }: { data: { day: string; count: number }[]; unit: string; emptyText?: string }) {
  // Fourteen empty columns say nothing: say it in words instead
  if (data.every((d) => d.count === 0)) {
    return (
      <div className="flex h-60 flex-col items-center justify-center gap-3 rounded-panel border border-dashed border-line text-center">
        <IconCircle icon={ChartNoAxesColumn} size="2xl" />
        <p className="max-w-xs text-sm text-muted">{emptyText ?? `No ${unit} in these ${data.length} days yet.`}</p>
      </div>
    );
  }
  const max = niceMax(Math.max(...data.map((d) => d.count)));
  const ticks = [max, max / 2, 0];
  const label = (iso: string) => DAY.format(new Date(`${iso}T00:00:00Z`));

  return (
    <div className="flex gap-3">
      {/* Y axis */}
      <div className="flex h-60 flex-col justify-between text-right text-xs text-muted tabular-nums" aria-hidden>
        {ticks.map((tick) => (
          <span key={tick} className="-my-2 leading-4">
            {formatNumber(tick)}
          </span>
        ))}
      </div>

      <div className="min-w-0 flex-1">
        <div className="relative h-60">
          {/* Gridlines */}
          <div className="absolute inset-0 flex flex-col justify-between" aria-hidden>
            {ticks.map((tick) => (
              <span key={tick} className="h-px w-full bg-line" />
            ))}
          </div>

          <ol className="absolute inset-0 flex items-end" aria-label={`${unit} per day`}>
            {data.map((d, index) => (
              <li
                key={d.day}
                tabIndex={0}
                aria-label={`${label(d.day)}: ${d.count} ${unit}`}
                className="group relative flex h-full flex-1 items-end justify-center rounded-t-md outline-offset-0 hover:bg-subtle/70 focus-visible:bg-subtle/70"
              >
                <span
                  className="w-[72%] max-w-6 rounded-t-[4px] bg-brand"
                  style={{ height: `${(d.count / max) * 100}%`, minHeight: d.count > 0 ? 3 : 0 }}
                />
                <span
                  role="tooltip"
                  className={`pointer-events-none absolute bottom-full z-10 mb-1 hidden rounded-xl bg-ink px-3 py-2 text-left text-xs whitespace-nowrap text-on-ink shadow-pop group-hover:block group-focus-visible:block ${
                    index < 2 ? "left-0" : index > data.length - 3 ? "right-0" : "left-1/2 -translate-x-1/2"
                  }`}
                >
                  <span className="block text-on-ink/70">{label(d.day)}</span>
                  <span className="block font-semibold">
                    {formatNumber(d.count)} {unit}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </div>

        {/* X axis: first, middle and last day only */}
        <div className="mt-2 flex justify-between text-xs text-muted" aria-hidden>
          <span>{label(data[0].day)}</span>
          <span>{label(data[Math.floor((data.length - 1) / 2)].day)}</span>
          <span>{label(data[data.length - 1].day)}</span>
        </div>
      </div>
    </div>
  );
}

/** Ranked horizontal bars with the value at the tip. One hue: the bars show size, not identity. */
export function RankedBars({ items, unit }: { items: { label: string; value: number; href?: string }[]; unit: string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="space-y-3">
      {items.map((item) => (
        <li key={item.label} className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-3 text-sm">
          <span className="truncate font-medium text-ink-2">{item.label}</span>
          <span className="flex items-center gap-2" title={`${item.label}: ${formatNumber(item.value)} ${unit}`}>
            <span
              className="h-3 rounded-r-[4px] bg-brand"
              style={{ width: `${(item.value / max) * 100}%`, minWidth: item.value > 0 ? 3 : 0 }}
              aria-hidden
            />
            <span className="shrink-0 font-semibold text-ink tabular-nums">{formatNumber(item.value)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** In words, when a chart has nothing to draw. */
function EmptyChart({ text, className = "h-64" }: { text: string; className?: string }) {
  return (
    <div className={`flex flex-col items-center justify-center gap-3 rounded-panel border border-dashed border-line text-center ${className}`}>
      <IconCircle icon={ChartNoAxesColumn} size="2xl" />
      <p className="max-w-xs text-sm text-muted">{text}</p>
    </div>
  );
}

/**
 * Reports per day as columns; the serious part of each day sits at the bottom
 * of its column in the status red, the rest in the accent above it, with a
 * thin gap between. Many days stay readable: columns narrow, and only a few
 * dates label the axis. Says so in words when the period is empty.
 */
export function ReportsPerDayChart({ data }: { data: { day: string; reports: number; serious: number }[] }) {
  if (data.every((d) => d.reports === 0)) return <EmptyChart text="No accidents were reported in this period." />;
  const max = niceMax(Math.max(...data.map((d) => d.reports)));
  const label = (iso: string) => DAY.format(new Date(`${iso}T00:00:00Z`));
  const marks = data.length <= 14 ? data.map((_, i) => i) : [0, Math.floor(data.length / 4), Math.floor(data.length / 2), Math.floor((3 * data.length) / 4), data.length - 1];
  return (
    <div>
      <div className="flex gap-3">
        <div className="flex h-64 flex-col justify-between text-right text-xs text-muted tabular-nums" aria-hidden>
          {[max, max / 2, 0].map((tick) => (
            <span key={tick} className="-my-2 leading-4">
              {formatNumber(tick)}
            </span>
          ))}
        </div>
        <div className="relative h-64 flex-1">
          {[0, 50, 100].map((p) => (
            <span key={p} className="absolute inset-x-0 border-t border-line" style={{ top: `${p}%` }} aria-hidden />
          ))}
          <ol className="absolute inset-0 flex items-end gap-[2px]" aria-label="Accidents reported per day">
            {data.map((d, index) => (
              <li
                key={d.day}
                tabIndex={0}
                aria-label={`${label(d.day)}: ${d.reports} reports, ${d.serious} serious`}
                className="group relative flex h-full flex-1 flex-col items-center justify-end rounded-t-md hover:bg-subtle/70 focus-visible:bg-subtle/70"
              >
                {d.reports - d.serious > 0 && (
                  <span className="w-full max-w-5 rounded-t-[4px] bg-brand" style={{ height: `${((d.reports - d.serious) / max) * 100}%`, minHeight: 3 }} />
                )}
                {d.serious > 0 && (
                  <span
                    className={`w-full max-w-5 bg-danger ${d.reports - d.serious > 0 ? "mt-[2px]" : "rounded-t-[4px]"}`}
                    style={{ height: `${(d.serious / max) * 100}%`, minHeight: 3 }}
                  />
                )}
                <span
                  role="tooltip"
                  className={`pointer-events-none absolute bottom-full z-10 mb-1 hidden rounded-xl bg-ink px-3 py-2 text-left text-xs whitespace-nowrap text-on-ink shadow-pop group-hover:block group-focus-visible:block ${
                    index < 2 ? "left-0" : index > data.length - 3 ? "right-0" : "left-1/2 -translate-x-1/2"
                  }`}
                >
                  <span className="block text-on-ink/70">{label(d.day)}</span>
                  <span className="block font-semibold">
                    {formatNumber(d.reports)} report{d.reports === 1 ? "" : "s"}
                  </span>
                  {d.serious > 0 && <span className="block">{formatNumber(d.serious)} serious</span>}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <div className="relative mt-2 ml-9 h-4 text-xs text-muted" aria-hidden>
        {marks.map((i) => (
          <span key={i} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `${((i + 0.5) / data.length) * 100}%` }}>
            {label(data[i].day)}
          </span>
        ))}
      </div>
      <ul className="mt-3 flex gap-5 text-xs text-muted">
        <li className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px] bg-brand" aria-hidden /> Reports
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-[3px] bg-danger" aria-hidden /> Of them serious
        </li>
      </ul>
    </div>
  );
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/**
 * When accidents happen: weekdays down, hours of the day across. One hue,
 * light to dark (more is darker), in five steps; every cell says its count on
 * hover. Says so in words when there is nothing to place.
 */
export function WeekHourHeatmap({ grid }: { grid: number[][] }) {
  const max = Math.max(0, ...grid.flat());
  if (max === 0) return <EmptyChart text="No accidents to place in the week for this period." className="h-56" />;
  const step = (v: number) => (v === 0 ? 0 : Math.min(5, Math.ceil((v / max) * 5)));
  const SHADES = ["bg-subtle", "bg-brand/20", "bg-brand/40", "bg-brand/60", "bg-brand/80", "bg-brand"];
  const busiest = grid.flatMap((hours, d) => hours.map((v, h) => ({ v, d, h }))).sort((a, b) => b.v - a.v)[0];
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] table-fixed border-separate border-spacing-[3px]" aria-label="Accidents by weekday and hour of the day">
          <colgroup>
            <col className="w-12" />
          </colgroup>
          <thead>
            <tr>
              <th />
              {Array.from({ length: 24 }, (_, h) => (
                <th key={h} scope="col" className="text-[10px] font-medium text-muted">
                  {h % 3 === 0 ? `${String(h).padStart(2, "0")}h` : <span className="sr-only">{h}h</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grid.map((hours, d) => (
              <tr key={d}>
                <th scope="row" className="pr-2 text-left text-xs font-medium text-ink-2">
                  {WEEKDAYS[d]}
                </th>
                {hours.map((v, h) => (
                  <td
                    key={h}
                    tabIndex={v ? 0 : -1}
                    title={`${WEEKDAY_NAMES[d]}, ${String(h).padStart(2, "0")}:00–${String(h).padStart(2, "0")}:59: ${v} accident${v === 1 ? "" : "s"}`}
                    className={`h-7 rounded-[5px] ${SHADES[step(v)]} transition-transform hover:scale-110`}
                  >
                    <span className="sr-only">{v}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
        <p>
          Busiest: <span className="font-semibold text-ink">{WEEKDAY_NAMES[busiest.d]}s around {String(busiest.h).padStart(2, "0")}:00</span> ({busiest.v})
        </p>
        <span className="flex items-center gap-1.5" aria-hidden>
          Fewer
          {SHADES.slice(1).map((c) => (
            <span key={c} className={`size-3 rounded-[3px] ${c}`} />
          ))}
          More
        </span>
      </div>
    </div>
  );
}
