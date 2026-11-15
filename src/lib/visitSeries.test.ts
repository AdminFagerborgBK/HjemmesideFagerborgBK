import { describe, expect, it } from 'vitest';
import { buildVisitSeries, busiestVisitPoint, type VisitPeriodRow } from './visitSeries';

const row = (period_start: string, visitors: number, views: number, bot_views: number): VisitPeriodRow => ({
  period_start,
  visitors,
  views,
  bot_views,
});

describe('buildVisitSeries', () => {
  it('fills missing days with zeros and keeps chronological order', () => {
    const series = buildVisitSeries(
      [row('2026-11-17', 4, 9, 1), row('2026-11-15', 2, 5, 0)],
      'day',
    );

    expect(series.map((p) => p.key)).toEqual(['2026-11-15', '2026-11-16', '2026-11-17']);
    expect(series.map((p) => p.visitors)).toEqual([2, 0, 4]);
    expect(series.map((p) => p.views)).toEqual([5, 0, 9]);
    expect(series.map((p) => p.bots)).toEqual([0, 0, 1]);
    expect(series[1].label).toBe('16.11');
    expect(series[1].longLabel).toBe('16. november 2026');
  });

  it('steps weekly buckets by seven days and labels the week by its Monday', () => {
    const series = buildVisitSeries(
      [row('2026-11-02', 3, 7, 2), row('2026-11-16', 6, 12, 0)],
      'week',
    );

    expect(series.map((p) => p.key)).toEqual(['2026-11-02', '2026-11-09', '2026-11-16']);
    expect(series.map((p) => p.visitors)).toEqual([3, 0, 6]);
    expect(series[0].longLabel).toBe('Uka som startet 2. november 2026');
  });

  it('snaps a midweek start date into its Monday bucket', () => {
    const series = buildVisitSeries([row('2026-11-04', 5, 8, 1)], 'week');

    expect(series).toHaveLength(1);
    expect(series[0].key).toBe('2026-11-02');
    expect(series[0].visitors).toBe(5);
  });

  it('returns nothing for empty or unreadable input', () => {
    expect(buildVisitSeries([], 'day')).toEqual([]);
    expect(buildVisitSeries([row('', 1, 1, 1)], 'day')).toEqual([]);
  });
});

describe('busiestVisitPoint', () => {
  it('picks the period with the most human visitors', () => {
    const series = buildVisitSeries(
      [row('2026-11-15', 2, 5, 0), row('2026-11-17', 9, 20, 4)],
      'day',
    );

    expect(busiestVisitPoint(series)?.key).toBe('2026-11-17');
  });

  it('is null when nobody visited', () => {
    expect(busiestVisitPoint(buildVisitSeries([row('2026-11-15', 0, 0, 3)], 'day'))).toBeNull();
    expect(busiestVisitPoint([])).toBeNull();
  });
});
