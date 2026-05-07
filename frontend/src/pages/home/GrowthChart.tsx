import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as d3 from 'd3';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr'];
const MONTH_KEYS = [
  'homeDashboard.monthJan',
  'homeDashboard.monthFeb',
  'homeDashboard.monthMar',
  'homeDashboard.monthApr',
] as const;

const SERIES = [
  {
    key: 'organisations',
    labelKey: 'homeDashboard.legendOrganisations',
    color: '#655dfc',
    values: [1, 2, 3, 5],
  },
  {
    key: 'users',
    labelKey: 'homeDashboard.legendUsers',
    color: '#00426b',
    values: [5, 12, 22, 32],
  },
  {
    key: 'products',
    labelKey: 'homeDashboard.legendProducts',
    color: '#5ca69e',
    values: [2, 20, 70, 155],
  },
];

interface TooltipState {
  xPx: number;
  monthIndex: number;
  closestSeries: number;
}

export default function GrowthChart() {
  const { t, i18n } = useTranslation();
  const svgRef = useRef<SVGSVGElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);

  // Translations stored in a ref
  const tlRef = useRef({
    months: MONTHS.slice(),
    labels: SERIES.map((s) => s.key),
  });
  tlRef.current = {
    months: MONTH_KEYS.map((k) => t(k)),
    labels: SERIES.map((s) => t(s.labelKey)),
  };

  const draw = useCallback(() => {
    if (!svgRef.current || !wrapRef.current) return;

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
      .domain(MONTHS)
      .range([0, iW])
      .padding(0.2);

    const yMax = d3.max(SERIES.flatMap((s) => s.values)) ?? 160;
    const yScale = d3
      .scaleLinear()
      .domain([0, yMax * 1.12])
      .range([iH, 0])
      .nice();

    const yTicks = yScale.ticks(5);
    const monthXPos = MONTHS.map((mo) => xScale(mo)!);

    g.selectAll('.hg')
      .data(yTicks)
      .enter()
      .append('line')
      .attr('x1', 0)
      .attr('x2', iW)
      .attr('y1', (d) => yScale(d))
      .attr('y2', (d) => yScale(d))
      .attr('stroke', '#f3f4f6')
      .attr('stroke-width', 1)
      .attr('stroke-dasharray', '4 4');

    g.selectAll('.vg')
      .data(MONTHS.slice(1))
      .enter()
      .append('line')
      .attr('x1', (d) => xScale(d)!)
      .attr('x2', (d) => xScale(d)!)
      .attr('y1', 0)
      .attr('y2', iH)
      .attr('stroke', '#f3f4f6')
      .attr('stroke-width', 1)
      .attr('stroke-dasharray', '4 4');

    g.append('line')
      .attr('x1', 0)
      .attr('x2', iW)
      .attr('y1', iH)
      .attr('y2', iH)
      .attr('stroke', '#d1d5db')
      .attr('stroke-width', 1.5);
    g.append('line')
      .attr('x1', 0)
      .attr('x2', 0)
      .attr('y1', 0)
      .attr('y2', iH)
      .attr('stroke', '#d1d5db')
      .attr('stroke-width', 1.5);

    g.selectAll('.yt')
      .data(yTicks)
      .enter()
      .append('text')
      .attr('x', -10)
      .attr('y', (d) => yScale(d))
      .attr('text-anchor', 'end')
      .attr('dominant-baseline', 'middle')
      .attr('fill', '#9ca3af')
      .attr('font-size', 12)
      .attr('font-family', 'sans-serif')
      .text((d) => String(d));

    MONTHS.forEach((mo, i) => {
      g.append('line')
        .attr('x1', monthXPos[i])
        .attr('x2', monthXPos[i])
        .attr('y1', iH)
        .attr('y2', iH + 5)
        .attr('stroke', '#d1d5db')
        .attr('stroke-width', 1.5);
      g.append('text')
        .attr('x', monthXPos[i])
        .attr('y', iH + 20)
        .attr('text-anchor', 'middle')
        .attr('fill', '#9ca3af')
        .attr('font-size', 12)
        .attr('font-family', 'sans-serif')
        .text(tlRef.current.months[i]);
    });

    const lineGen = d3
      .line<number>()
      .x((_, i) => xScale(MONTHS[i])!)
      .y((d) => yScale(d))
      .curve(d3.curveMonotoneX);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const pathEls: d3.Selection<SVGPathElement, any, any, any>[] = [];

    SERIES.forEach((series, si) => {
      const path = g
        .append<SVGPathElement>('path')
        .datum(series.values)
        .attr('fill', 'none')
        .attr('stroke', series.color)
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

      series.values.forEach((val, i) => {
        g.append('circle')
          .attr('cx', monthXPos[i])
          .attr('cy', yScale(val))
          .attr('r', 3.5)
          .attr('fill', 'white')
          .attr('stroke', series.color)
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
      .attr('stroke', '#94a3b8')
      .attr('stroke-width', 1)
      .attr('stroke-dasharray', '4 3')
      .style('opacity', 0)
      .style('pointer-events', 'none');

    const hoverDots = SERIES.map((series) =>
      MONTHS.map((_, mi) =>
        g
          .append('circle')
          .attr('cx', monthXPos[mi])
          .attr('cy', yScale(series.values[mi]))
          .attr('r', 0)
          .attr('fill', 'white')
          .attr('stroke', series.color)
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

        const closestSeries = SERIES.reduce((best, series, i) => {
          const dist = Math.abs(yScale(series.values[closestMonth]) - my);
          const bDist = Math.abs(
            yScale(SERIES[best].values[closestMonth]) - my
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
  }, []);

  useEffect(() => {
    draw();
    const ro = new ResizeObserver(draw);
    if (wrapRef.current) ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, [draw]);

  useEffect(() => {
    draw();
  }, [draw, i18n.language]);

  return (
    <div>
      <div ref={wrapRef} className="w-full relative">
        <svg ref={svgRef} className="block" />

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
              {SERIES.map((s, i) => {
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

      <div className="flex justify-center items-center space-x-5 mt-4">
        {SERIES.map((s, i) => (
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
