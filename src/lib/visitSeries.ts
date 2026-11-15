export type VisitBucket = 'day' | 'week';

export type VisitPeriodRow = {
  period_start: string;
  visitors: number;
  views: number;
  bot_views: number;
};

export type VisitPoint = {
  key: string;
  label: string;
  longLabel: string;
  visitors: number;
  views: number;
  bots: number;
};

const DAY_MS = 86_400_000;
const MONTHS = [
  'januar',
  'februar',
  'mars',
  'april',
  'mai',
  'juni',
  'juli',
  'august',
  'september',
  'oktober',
  'november',
  'desember',
];

/** Parse a `YYYY-MM-DD` calendar day as UTC midnight (no browser timezone drift). */
function parseDay(iso: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  if (!match) return NaN;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function toIso(dayMs: number): string {
  const d = new Date(dayMs);
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${d.getUTCFullYear()}-${month}-${day}`;
}

/** Snap any day to the Monday of its week so weekly buckets always line up. */
function snapToWeekStart(dayMs: number): number {
  const weekday = (new Date(dayMs).getUTCDay() + 6) % 7; // Mon = 0 ... Sun = 6
  return dayMs - weekday * DAY_MS;
}

function shortLabel(dayMs: number): string {
  const d = new Date(dayMs);
  return `${d.getUTCDate()}.${d.getUTCMonth() + 1}`;
}

function longLabel(dayMs: number, bucket: VisitBucket): string {
  const d = new Date(dayMs);
  const text = `${d.getUTCDate()}. ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  return bucket === 'week' ? `Uka som startet ${text}` : text;
}

/**
 * Turn the raw aggregate rows from `page_visit_stats` into a continuous series:
 * periods with no traffic are filled in with zeros so the chart never hides a
 * quiet day or week.
 */
export function buildVisitSeries(rows: VisitPeriodRow[], bucket: VisitBucket): VisitPoint[] {
  const step = bucket === 'week' ? 7 * DAY_MS : DAY_MS;
  const merged = new Map<number, { visitors: number; views: number; bots: number }>();

  for (const row of rows ?? []) {
    let day = parseDay(row.period_start);
    if (Number.isNaN(day)) continue;
    if (bucket === 'week') day = snapToWeekStart(day);
    const prev = merged.get(day) ?? { visitors: 0, views: 0, bots: 0 };
    merged.set(day, {
      visitors: prev.visitors + Number(row.visitors ?? 0),
      views: prev.views + Number(row.views ?? 0),
      bots: prev.bots + Number(row.bot_views ?? 0),
    });
  }

  if (merged.size === 0) return [];

  const keys = [...merged.keys()].sort((a, b) => a - b);
  const last = keys[keys.length - 1];
  const points: VisitPoint[] = [];

  for (let day = keys[0]; day <= last; day += step) {
    const value = merged.get(day) ?? { visitors: 0, views: 0, bots: 0 };
    points.push({
      key: toIso(day),
      label: shortLabel(day),
      longLabel: longLabel(day, bucket),
      visitors: value.visitors,
      views: value.views,
      bots: value.bots,
    });
  }

  return points;
}

/** The busiest day/week in the series, or null when there is no human traffic. */
export function busiestVisitPoint(points: VisitPoint[]): VisitPoint | null {
  let best: VisitPoint | null = null;
  for (const point of points) {
    if (point.visitors <= 0) continue;
    if (best === null || point.visitors > best.visitors) best = point;
  }
  return best;
}
