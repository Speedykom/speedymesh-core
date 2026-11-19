import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import * as d3 from 'd3';
import { Loader2 } from 'lucide-react';
import { useDateFormat } from '@/common/hooks/use-date-format';
import { useGetValidationTrendQuery } from '@/modules/data-product/data-product';
import type {
  ValidationTrendDays,
  ValidationTrendPoint,
} from '@/modules/data-product/interface';
import {
  complianceLine,
  displayComplianceScore,
  healthTrend,
} from '@/modules/data-product/utils/quality';

const PERIODS: ValidationTrendDays[] = [7, 30, 90];
const HEIGHT = 200;
const MARGIN = { top: 12, right: 44, bottom: 28, left: 40 };
// Wide enough for the French sentence on one line.
const TOOLTIP_WIDTH = 260;

// The chosen period survives leaving the tab and coming back, per product.
const periodKey = (id: string) => `quality-trend-days:${id}`;
const readPeriod = (id: string): ValidationTrendDays => {
  try {
    const stored = Number(sessionStorage.getItem(periodKey(id)));
    return PERIODS.includes(stored as ValidationTrendDays)
      ? (stored as ValidationTrendDays)
      : 30;
  } catch {
    return 30;
  }
};
const savePeriod = (id: string, days: ValidationTrendDays) => {
  try {
    sessionStorage.setItem(periodKey(id), String(days));
  } catch {
    // The choice then lasts only while the tab stays open.
  }
};

/** A product's compliance over a period, one point per validation run
 * (SPEED-1870). One series, so no legend: the title names it. Runs where no
 * check could run leave a gap in the line and a mark under the axis, never a
 * 0%. Every value is also in the history list below, so hover is never the
 * only way to read one. */
export default function ComplianceTrend({
  dataProductId,
}: {
  dataProductId: string;
}) {
  const { t } = useTranslation();
  const { formatDateTime, locale } = useDateFormat();
  const [days, setDays] = useState<ValidationTrendDays>(() =>
    readPeriod(dataProductId)
  );
  const { data, isLoading, isError } = useGetValidationTrendQuery({
    dataProductId,
    days,
  });
  const points = useMemo<ValidationTrendPoint[]>(
    () => data?.points ?? [],
    [data]
  );
  const trend = healthTrend(points);
  const hasChart = trend !== null;

  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);

  // The plot follows its container's width (desktop and small screens).
  useEffect(() => {
    const node = wrapRef.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width)
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasChart]);

  const choose = (next: ValidationTrendDays) => {
    setDays(next);
    setActive(null);
    savePeriod(dataProductId, next);
  };

  const plotWidth = Math.max(width - MARGIN.left - MARGIN.right, 0);
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const x = useMemo(() => {
    const end = new Date();
    const start = new Date(end.getTime() - days * 24 * 60 * 60 * 1000);
    return d3.scaleTime().domain([start, end]).range([0, plotWidth]);
  }, [days, plotWidth]);
  const y = d3.scaleLinear().domain([0, 100]).range([plotHeight, 0]);
  const xOf = (point: ValidationTrendPoint) => x(new Date(point.timestamp_end));
  const linePath =
    d3
      .line<ValidationTrendPoint>()
      .defined((point) => point.compliance_score !== null)
      .x(xOf)
      .y((point) => y(point.compliance_score ?? 0))(points) ?? '';
  const tickFormat = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
  });

  // The crosshair finds the nearest run along the time axis.
  const onPointerMove = (event: PointerEvent<SVGRectElement>) => {
    const left = event.currentTarget.getBoundingClientRect().left;
    const at = event.clientX - left;
    let nearest = 0;
    points.forEach((point, index) => {
      if (Math.abs(xOf(point) - at) < Math.abs(xOf(points[nearest]) - at)) {
        nearest = index;
      }
    });
    setActive(nearest);
  };
  const onKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      const step = event.key === 'ArrowLeft' ? -1 : 1;
      setActive((current) =>
        Math.min(
          Math.max((current ?? points.length - 1) + step, 0),
          points.length - 1
        )
      );
    } else if (event.key === 'Escape') {
      setActive(null);
    }
  };

  const hovered = active !== null ? points[active] : null;
  const hoveredLine = hovered ? complianceLine(hovered) : null;
  const lastScored = [...points]
    .reverse()
    .find((point) => point.compliance_score !== null);

  return (
    <section
      className="bg-white border border-hairline rounded-lg overflow-hidden"
      data-testid="quality-trend"
    >
      <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-hairline">
        <div>
          <p className="text-xs font-semibold text-muted uppercase tracking-wide">
            {t('dataProductDetails.quality.trend.title')}
          </p>
          {trend && (
            <p
              className="text-sm font-semibold text-ink leading-snug"
              data-testid="quality-trend-summary"
            >
              {t(`dataProductDetails.quality.trend.${trend.direction}`, {
                days,
                from: trend.from,
                to: trend.to,
              })}
            </p>
          )}
        </div>
        <div
          role="radiogroup"
          aria-label={t('dataProductDetails.quality.trend.periodLabel')}
          className="inline-flex rounded-md border border-hairline p-0.5 self-start sm:self-auto"
        >
          {PERIODS.map((period) => (
            <button
              key={period}
              type="button"
              role="radio"
              aria-checked={days === period}
              onClick={() => choose(period)}
              className={`px-3 py-1 text-xs font-medium rounded ${
                days === period
                  ? 'bg-primary/10 text-primary'
                  : 'text-muted hover:text-ink'
              }`}
            >
              {t('dataProductDetails.quality.trend.period', {
                count: period,
              })}
            </button>
          ))}
        </div>
      </div>

      <div className="px-5 py-5">
        {isLoading ? (
          <div className="h-[200px] flex items-center justify-center text-muted">
            <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
          </div>
        ) : isError ? (
          <p className="text-sm text-muted">
            {t('dataProductDetails.quality.trend.error')}
          </p>
        ) : !trend ? (
          <p className="text-sm text-muted" data-testid="quality-trend-empty">
            {t('dataProductDetails.quality.trend.notEnough')}
          </p>
        ) : (
          <div ref={wrapRef} className="relative">
            {width > 0 && (
              <svg
                width={width}
                height={HEIGHT}
                role="img"
                aria-label={t('dataProductDetails.quality.trend.ariaLabel', {
                  days,
                })}
                tabIndex={0}
                onKeyDown={onKeyDown}
                onBlur={() => setActive(null)}
                className="block focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 rounded"
              >
                <g transform={`translate(${MARGIN.left},${MARGIN.top})`}>
                  {[0, 50, 100].map((tick) => (
                    <g key={tick} transform={`translate(0,${y(tick)})`}>
                      <line
                        x2={plotWidth}
                        className="text-gray-200"
                        stroke="currentColor"
                      />
                      <text
                        x={-8}
                        dy="0.32em"
                        textAnchor="end"
                        className="fill-muted text-[11px]"
                      >
                        {tick}%
                      </text>
                    </g>
                  ))}
                  {x
                    .ticks(Math.max(Math.floor(plotWidth / 110), 2))
                    .map((tick) => (
                      <text
                        key={tick.toISOString()}
                        x={x(tick)}
                        y={plotHeight + 18}
                        textAnchor="middle"
                        className="fill-muted text-[11px]"
                      >
                        {tickFormat.format(tick)}
                      </text>
                    ))}

                  {hovered && (
                    <line
                      x1={xOf(hovered)}
                      x2={xOf(hovered)}
                      y2={plotHeight}
                      className="text-gray-300"
                      stroke="currentColor"
                    />
                  )}
                  <path
                    d={linePath}
                    fill="none"
                    strokeWidth={2}
                    strokeLinejoin="round"
                    className="text-primary"
                    stroke="currentColor"
                  />
                  {points.map((point, index) =>
                    point.compliance_score === null ? (
                      // No check could run: a mark under the axis, not 0%.
                      <line
                        key={point.timestamp_end}
                        x1={xOf(point)}
                        x2={xOf(point)}
                        y1={plotHeight + 2}
                        y2={plotHeight + 7}
                        strokeWidth={2}
                        className="text-gray-400"
                        stroke="currentColor"
                      />
                    ) : (
                      <circle
                        key={point.timestamp_end}
                        cx={xOf(point)}
                        cy={y(point.compliance_score)}
                        r={index === active ? 5 : 4}
                        className="text-primary"
                        fill="currentColor"
                        stroke="white"
                        strokeWidth={2}
                      />
                    )
                  )}
                  {lastScored && (
                    <text
                      x={xOf(lastScored) + 9}
                      y={y(lastScored.compliance_score ?? 0)}
                      dy="0.32em"
                      className="fill-ink text-[11px] font-semibold"
                    >
                      {displayComplianceScore(lastScored.compliance_score)}%
                    </text>
                  )}
                  <rect
                    width={plotWidth}
                    height={plotHeight + MARGIN.bottom}
                    fill="transparent"
                    onPointerMove={onPointerMove}
                    onPointerLeave={() => setActive(null)}
                  />
                </g>
              </svg>
            )}

            {hovered && (
              <div
                role="status"
                className="pointer-events-none absolute z-10 rounded-md border border-hairline bg-white px-3 py-2 shadow-md text-xs"
                // Away from the line: scores are usually high, so the tooltip
                // sits in the empty lower part, and moves up for low scores.
                style={{
                  ...((hovered.compliance_score ?? 100) > 50
                    ? { top: MARGIN.top + plotHeight - 64 }
                    : { top: MARGIN.top }),
                  left: Math.min(
                    Math.max(MARGIN.left + xOf(hovered) - TOOLTIP_WIDTH / 2, 0),
                    Math.max(width - TOOLTIP_WIDTH, 0)
                  ),
                  width: TOOLTIP_WIDTH,
                }}
              >
                <p className="font-semibold text-ink">
                  {hoveredLine?.kind === 'score'
                    ? t('dataProductDetails.quality.scoreLine', {
                        count: hoveredLine.ran,
                        passed: hoveredLine.passed,
                        ran: hoveredLine.ran,
                        score: hoveredLine.score,
                      })
                    : t('dataProductDetails.quality.noScore')}
                </p>
                <p className="text-muted mt-0.5">
                  {formatDateTime(hovered.timestamp_end)} ·{' '}
                  {t(`dataProductDetails.quality.status.${hovered.result}`, {
                    defaultValue: hovered.result,
                  })}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
