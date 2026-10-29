import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as d3 from 'd3';

export interface ChartSeries {
  key: string;
  labelKey: string;
  color: string;
  values: number[];
}

interface TooltipState {
  xPx: number;
  monthIndex: number;
  closestSeries: number;
}

/** A labelled colour marker drawn in the upper-right corner of the plot. */
export interface ChartLegendItem {
  key: string;
  labelKey: string;
  color: string;
}

export interface ChartAnnotation {
  /** Index into `months` where the marker is drawn. */
  index: number;
  /** Shown as a title tooltip on the marker. */
  label: string;
}

interface GrowthChartProps {
  months: string[];
  series: ChartSeries[];
  isLoading?: boolean;
  /** Optional dashed vertical marker, e.g. "counting method changed here". */
  annotation?: ChartAnnotation;
  /** Optional corner legend over the plot, in addition to the one below it. */
  legend?: ChartLegendItem[];
  /** Formats y-axis values and tooltip values for the chart's unit. */
  formatValue?: (value: number) => string;
}

export default function GrowthChart({
  months,
  series,
  isLoading,
  annotation,
  legend,
  formatValue = (value) => String(value),
}: GrowthChartProps) {
  const { t, i18n } = useTranslation();
  const svgRef = useRef<SVGSVGElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  const tlRef = useRef({
    months: months.slice(),
    labels: series.map((s) => s.key),
  });
  tlRef.current = {
    months: months.slice(),
    labels: series.map((s) => t(s.labelKey)),
  };

  const draw = useCallback(() => {
    if (!svgRef.current || !wrapRef.current) return;
    if (!months.length || !series.length) return;

    const W = wrapRef.current.clientWidth;
    const H = 300;
    const m = { top: 16, right: 24, bottom: 44, left: 52 };
    const iW = W - m.left - m.right;
    const iH = H - m.top - m.bottom;

    const svg = d3.select(svgRef.current);
    svg.selectAll('*').remove();
    svg.attr('width', W).attr('height', H);

    const g = svg
      .append('g')
      .attr('transform', `translate(${m.left},${m.top})`);

    const xScale = d3
      .scalePoint<string>()
      .domain(months)
      .range([0, iW])
      .padding(0.2);

    const yMax = d3.max(series.flatMap((s) => s.values)) ?? 10;
    const yScale = d3
      .scaleLinear()
      .domain([0, yMax * 1.12])
      .range([iH, 0])
      .nice();

    const yTicks = yScale.ticks(5);
    const monthXPos = months.map((mo) => xScale(mo)!);

    g.selectAll('.hg')
      .data(yTicks)
      .enter()
      .append('line')
      .attr('x1', 0)
      .attr('x2', iW)
      .attr('y1', (d) => yScale(d))
      .attr('y2', (d) => yScale(d))
      .style('stroke', 'rgb(var(--color-surface-muted))')
      .attr('stroke-width', 1)
      .attr('stroke-dasharray', '4 4');

    g.selectAll('.vg')
      .data(months.slice(1))
      .enter()
      .append('line')
      .attr('x1', (d) => xScale(d)!)
      .attr('x2', (d) => xScale(d)!)
      .attr('y1', 0)
      .attr('y2', iH)
      .style('stroke', 'rgb(var(--color-surface-muted))')
      .attr('stroke-width', 1)
      .attr('stroke-dasharray', '4 4');

    if (
      annotation &&
      annotation.index >= 0 &&
      annotation.index < months.length
    ) {
      const ax = monthXPos[annotation.index];
      g.append('line')
        .attr('x1', ax)
        .attr('x2', ax)
        .attr('y1', 0)
        .attr('y2', iH)
        .style('stroke', 'rgb(var(--color-status-dot-warning))')
        .attr('stroke-width', 1.5)
        .attr('stroke-dasharray', '3 3')
        .append('title')
        .text(annotation.label);
      g.append('circle')
        .attr('cx', ax)
        .attr('cy', -6)
        .attr('r', 4)
        .style('fill', 'rgb(var(--color-status-dot-warning))')
        .style('cursor', 'help')
        .append('title')
        .text(annotation.label);
    }

    g.append('line')
      .attr('x1', 0)
      .attr('x2', iW)
      .attr('y1', iH)
      .attr('y2', iH)
      .style('stroke', 'rgb(var(--color-border-strong))')
      .attr('stroke-width', 1.5);
    g.append('line')
      .attr('x1', 0)
      .attr('x2', 0)
      .attr('y1', 0)
      .attr('y2', iH)
      .style('stroke', 'rgb(var(--color-border-strong))')
      .attr('stroke-width', 1.5);

    g.selectAll('.yt')
      .data(yTicks)
      .enter()
      .append('text')
      .attr('x', -10)
      .attr('y', (d) => yScale(d))
      .attr('text-anchor', 'end')
      .attr('dominant-baseline', 'middle')
      .style('fill', 'rgb(var(--color-chart-axis-label))')
      .attr('font-size', 12)
      .attr('font-family', 'sans-serif')
      .text((d) => formatValue(d));

    // Skip intermediate month labels once there isn't enough width to fit
    // one per month without overlapping. Walk left to right and only keep a
    // label once it's at least minLabelSpacing past the last kept one, then
    // make sure the most recent month is always included — swapping out the
    // last greedily-kept label for it if the two would otherwise land too
    // close together. Because x-positions only increase with index, the
    // final pair is then guaranteed to be at least minLabelSpacing apart:
    // whatever label preceded the swapped-out one was already that far from
    // it, and the most recent month's position is never behind it.
    const minLabelSpacing = 42;
    const visibleLabelIndexList: number[] = [];
    let lastShownX = -Infinity;
    months.forEach((_, i) => {
      if (monthXPos[i] - lastShownX >= minLabelSpacing) {
        visibleLabelIndexList.push(i);
        lastShownX = monthXPos[i];
      }
    });
    const lastMonthIndex = months.length - 1;
    const lastShownIndex =
      visibleLabelIndexList[visibleLabelIndexList.length - 1];
    if (lastShownIndex !== lastMonthIndex) {
      if (
        visibleLabelIndexList.length > 1 &&
        monthXPos[lastMonthIndex] - lastShownX < minLabelSpacing
      ) {
        visibleLabelIndexList.pop();
      }
      visibleLabelIndexList.push(lastMonthIndex);
    }
    const visibleLabelIndices = new Set(visibleLabelIndexList);

    months.forEach((mo, i) => {
      g.append('line')
        .attr('x1', monthXPos[i])
        .attr('x2', monthXPos[i])
        .attr('y1', iH)
        .attr('y2', iH + 5)
        .style('stroke', 'rgb(var(--color-border-strong))')
        .attr('stroke-width', 1.5);

      if (visibleLabelIndices.has(i)) {
        g.append('text')
          .attr('x', monthXPos[i])
          .attr('y', iH + 20)
          .attr('text-anchor', 'middle')
          .style('fill', 'rgb(var(--color-chart-axis-label))')
          .attr('font-size', 12)
          .attr('font-family', 'sans-serif')
          .text(tlRef.current.months[i]);
      }
    });

    const lineGen = d3
      .line<number>()
      .x((_, i) => xScale(months[i])!)
      .y((d) => yScale(d))
      .curve(d3.curveMonotoneX);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const pathEls: d3.Selection<SVGPathElement, any, any, any>[] = [];

    series.forEach((s, si) => {
      const path = g
        .append<SVGPathElement>('path')
        .datum(s.values)
        .attr('fill', 'none')
        .style('stroke', s.color)
        .attr('stroke-width', 2)
        .attr('stroke-linecap', 'round')
        .attr('stroke-linejoin', 'round')
        .attr('d', lineGen);

      pathEls.push(path);

      const len = (path.node() as SVGPathElement).getTotalLength();
      path
        .attr('stroke-dasharray', `${len} ${len}`)
        .attr('stroke-dashoffset', len)
        .transition()
        .duration(1400)
        .delay(si * 180)
        .ease(d3.easeCubicInOut)
        .attr('stroke-dashoffset', 0);

      s.values.forEach((val, i) => {
        g.append('circle')
          .attr('cx', monthXPos[i])
          .attr('cy', yScale(val))
          .attr('r', 3.5)
          .attr('fill', 'white')
          .style('stroke', s.color)
          .attr('stroke-width', 2)
          .attr('opacity', 0)
          .transition()
          .duration(250)
          .delay(1450 + si * 180)
          .attr('opacity', 1);
      });
    });

    const crosshair = g
      .append('line')
      .attr('y1', 0)
      .attr('y2', iH)
      .style('stroke', 'rgb(var(--color-chart-crosshair))')
      .attr('stroke-width', 1)
      .attr('stroke-dasharray', '4 3')
      .style('opacity', 0)
      .style('pointer-events', 'none');

    const hoverDots = series.map((s) =>
      months.map((_, mi) =>
        g
          .append('circle')
          .attr('cx', monthXPos[mi])
          .attr('cy', yScale(s.values[mi]))
          .attr('r', 0)
          .attr('fill', 'white')
          .style('stroke', s.color)
          .attr('stroke-width', 2.5)
          .style('pointer-events', 'none')
      )
    );

    g.append('rect')
      .attr('width', iW)
      .attr('height', iH)
      .attr('fill', 'none')
      .style('pointer-events', 'all')
      .style('cursor', 'crosshair')
      .on('mousemove', function (event: MouseEvent) {
        const [mx, my] = d3.pointer(event);

        const closestMonth = monthXPos.reduce(
          (best, xp, i) =>
            Math.abs(xp - mx) < Math.abs(monthXPos[best] - mx) ? i : best,
          0
        );

        const closestSeries = series.reduce((best, s, i) => {
          const dist = Math.abs(yScale(s.values[closestMonth]) - my);
          const bDist = Math.abs(
            yScale(series[best].values[closestMonth]) - my
          );
          return dist < bDist ? i : best;
        }, 0);

        const xPos = monthXPos[closestMonth];
        crosshair.attr('x1', xPos).attr('x2', xPos).style('opacity', 1);

        pathEls.forEach((path, i) => {
          path
            .transition()
            .duration(80)
            .attr('stroke-width', i === closestSeries ? 3 : 1.5)
            .style('opacity', i === closestSeries ? 1 : 0.25);
        });

        hoverDots.forEach((seriesDots, si) => {
          seriesDots.forEach((dot, mi) => {
            const r = mi === closestMonth ? (si === closestSeries ? 7 : 5) : 0;
            dot.transition().duration(70).attr('r', r);
          });
        });

        setTooltip({
          xPx: m.left + xPos,
          monthIndex: closestMonth,
          closestSeries,
        });
      })
      .on('mouseleave', function () {
        crosshair.style('opacity', 0);
        pathEls.forEach((path) =>
          path
            .transition()
            .duration(200)
            .attr('stroke-width', 2)
            .style('opacity', 1)
        );
        hoverDots.forEach((seriesDots) =>
          seriesDots.forEach((dot) =>
            dot.transition().duration(160).attr('r', 0)
          )
        );
        setTooltip(null);
      });
  }, [months, series, annotation, formatValue]);

  useEffect(() => {
    draw();
    const ro = new ResizeObserver(draw);
    if (wrapRef.current) ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, [draw]);

  useEffect(() => {
    draw();
  }, [draw, i18n.language]);

  if (isLoading) {
    return (
      <div className="w-full h-[300px] rounded-lg bg-gray-100 animate-pulse" />
    );
  }

  return (
    <div>
      <div ref={wrapRef} className="w-full relative">
        <svg ref={svgRef} className="block" />

        {legend && legend.length > 0 && (
          <ul className="absolute right-3 top-1 z-10 m-0 list-none rounded-lg border border-border bg-surface px-2.5 py-1.5 shadow-sm">
            {legend.map((item) => (
              <li
                key={item.key}
                className="flex items-center gap-1.5 text-[11px] font-medium text-fg-muted"
              >
                <span
                  aria-hidden="true"
                  className="h-2 w-2 flex-shrink-0 rounded-full"
                  style={{ backgroundColor: item.color }}
                />
                {t(item.labelKey)}
              </li>
            ))}
          </ul>
        )}

        {tooltip !== null && (
          <div
            className="absolute top-2 z-20 pointer-events-none"
            style={{
              left: tooltip.xPx,
              transform:
                tooltip.xPx > (wrapRef.current?.clientWidth ?? 0) * 0.55
                  ? 'translateX(calc(-100% - 14px))'
                  : 'translateX(14px)',
            }}
          >
            <div className="bg-white rounded-xl border border-gray-200 shadow-[0_4px_24px_rgba(0,0,0,0.10)] px-3.5 py-3 min-w-[168px]">
              <div className="text-[11px] font-semibold text-gray-400 uppercase tracking-wider mb-2.5">
                {tlRef.current.months[tooltip.monthIndex]}
              </div>
              {series.map((s, i) => {
                const isActive = i === tooltip.closestSeries;
                return (
                  <div
                    key={s.key}
                    className={`flex items-center gap-2 py-[3px] transition-opacity ${isActive ? 'opacity-100' : 'opacity-50'}`}
                  >
                    <span
                      className="w-2 h-2 rounded-full flex-shrink-0"
                      style={{ backgroundColor: s.color }}
                    />
                    <span className="text-[12px] text-gray-600 flex-1">
                      {tlRef.current.labels[i]}
                    </span>
                    <span
                      className={`text-[13px] font-semibold ml-2 ${isActive ? 'text-gray-900' : 'text-gray-500'}`}
                    >
                      {s.values[tooltip.monthIndex]}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-wrap justify-center items-center gap-x-5 gap-y-2 mt-4 px-2">
        {series.map((s, i) => (
          <div
            key={s.key}
            className="flex items-center"
            style={{ color: s.color }}
          >
            <svg width="20" height="12" viewBox="0 0 20 12" className="mr-1.5">
              <line
                x1="0"
                y1="6"
                x2="20"
                y2="6"
                stroke="currentColor"
                strokeWidth="2"
              />
              <circle
                cx="10"
                cy="6"
                r="2.5"
                fill="white"
                stroke="currentColor"
                strokeWidth="2"
              />
            </svg>
            <span className="text-[13px] font-medium">
              {tlRef.current.labels[i]}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
