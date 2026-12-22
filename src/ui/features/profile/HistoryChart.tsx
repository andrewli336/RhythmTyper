import { useMemo, useState } from 'react';
import styles from './HistoryChart.module.css';

// One day of rank_history
// Days that were filled in later may not have a rank
interface HistoryPoint {
  date: string;
  rank?: number | null;
  pp?: number | null;
}

type HistoryMetric = 'rank' | 'pp';

interface MetricConfig {
  getValue: (d: HistoryPoint) => number | null | undefined;
  inverted: boolean;
  getDomain: (values: number[]) => [number, number];
  formatValue: (v: number) => string;
  formatTooltip: (v: number) => string;
  emptyText: string;
}

interface ScreenPoint {
  point: HistoryPoint;
  x: number;
  y: number;
}

interface ChartData {
  points: ScreenPoint[];
  minValue?: number;
  maxValue?: number;
  yScale?: (value: number) => number;
}

const RANGE_OPTIONS = [
  { label: '30d', value: 30 },
  { label: '90d', value: 90 },
  { label: '1yr', value: 365 },
  { label: 'All', value: Infinity }
];

const PADDING = { top: 10, right: 50, bottom: 28, left: 60 };
const WIDTH = 800;
const HEIGHT = 200;
const chartWidth = WIDTH - PADDING.left - PADDING.right;
const chartHeight = HEIGHT - PADDING.top - PADDING.bottom;
const DENSE_POINT_THRESHOLD = 60; // Past this many points, the dots get smaller
const MAX_DATE_LABELS = 6;

// Points are UTC days like the heatmap's, and they're shown in UTC
// Otherwise players west of UTC would see each one a day early
const formatDate = (date: string, withYear = false) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    ...(withYear && { year: 'numeric' })
  });

const METRICS: Record<HistoryMetric, MetricConfig> = {
  rank: {
    getValue: (d) => d.rank,
    inverted: true, // A lower rank number (better) goes higher on the chart
    getDomain: (values) => [
      Math.max(1, Math.min(...values) - 5),
      Math.max(...values) + 5
    ],
    formatValue: (v) => `#${Math.round(v)}`,
    formatTooltip: (v) => `Rank #${Math.round(v)}`,
    emptyText: 'No rank history data'
  },
  pp: {
    getValue: (d) => d.pp,
    inverted: false,
    getDomain: (values) => {
      const min = Math.min(...values);
      const max = Math.max(...values);
      const pad = Math.max(5, (max - min) * 0.05);
      return [Math.max(0, min - pad), max + pad];
    },
    formatValue: (v) => `${Math.round(v)}pp`,
    formatTooltip: (v) => `${Math.round(v)}pp`,
    emptyText: 'No PP history data'
  }
};

interface HistoryChartProps {
  data: readonly HistoryPoint[] | null | undefined;
  metric: HistoryMetric;
  title: string;
}

const HistoryChart = ({ data, metric, title }: HistoryChartProps) => {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [range, setRange] = useState(30);

  const cfg = METRICS[metric];
  const otherMetric = metric === 'rank' ? METRICS.pp : METRICS.rank;

  const chartData = useMemo((): ChartData => {
    // Backfilled entries might not have a rank
    const valid = (data || []).filter(d => cfg.getValue(d) != null);
    const recent = range === Infinity ? valid : valid.slice(-range);
    if (recent.length === 0) return { points: [] };

    const [minValue, maxValue] = cfg.getDomain(recent.map(cfg.getValue) as number[]);

    const xScale = (index: number) => {
      if (recent.length === 1) return PADDING.left + chartWidth / 2;
      return PADDING.left + (index / (recent.length - 1)) * chartWidth;
    };

    const yScale = (value: number) => {
      if (maxValue === minValue) return PADDING.top + chartHeight / 2;
      const normalized = cfg.inverted
        ? (maxValue - value) / (maxValue - minValue)
        : (value - minValue) / (maxValue - minValue);
      return PADDING.top + (1 - normalized) * chartHeight;
    };

    const points = recent.map((point, i) => ({
      point,
      x: xScale(i),
      y: yScale(cfg.getValue(point)!)
    }));

    return { points, minValue, maxValue, yScale };
  }, [data, cfg, range]);

  const { points } = chartData;

  const linePath = useMemo(
    () => points.map(({ x, y }, i) => `${i === 0 ? 'M' : 'L'} ${x} ${y}`).join(' '),
    [points]
  );

  const areaPath = useMemo(() => {
    if (points.length === 0) return '';
    const bottomY = HEIGHT - PADDING.bottom;
    return `${linePath} L ${points[points.length - 1]!.x} ${bottomY} L ${PADDING.left} ${bottomY} Z`;
  }, [points, linePath]);

  const hovered = hoveredIndex === null ? undefined : points[hoveredIndex];

  const handleRangeChange = (value: number) => {
    setRange(value);
    setHoveredIndex(null);
  };

  const header = (
    <div className={styles.header}>
      <h3 className={styles.title}>{title}</h3>
      {points.length > 0 && (
        <div className={styles.rangeSelector}>
          {RANGE_OPTIONS.map(({ label, value }) => (
            <button
              key={label}
              className={`${styles.rangeButton} ${range === value ? styles.rangeButtonActive : ''}`}
              onClick={() => handleRangeChange(value)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );

  if (points.length === 0) {
    return (
      <div className={styles.container}>
        {header}
        <div className={styles.emptyState}>
          <p>{cfg.emptyText}</p>
        </div>
      </div>
    );
  }

  const gradientId = `historyGradient-${metric}`;
  const hoveredOtherValue = hovered && otherMetric.getValue(hovered.point);
  const pointRadius = points.length > DENSE_POINT_THRESHOLD ? 2.5 : 4;

  const labelCount = Math.min(MAX_DATE_LABELS, points.length);
  const dateLabelIndices = labelCount <= 1
    ? [0]
    : [...new Set(
        Array.from({ length: labelCount }, (_, i) =>
          Math.round((i * (points.length - 1)) / (labelCount - 1))
        )
      )];

  return (
    <div className={styles.container}>
      {header}
      <div className={styles.chartArea}>
        <svg width={WIDTH} height={HEIGHT} className={styles.svg}>
          <defs>
            <linearGradient id={gradientId} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="var(--accent-primary)" stopOpacity="0.3" />
              <stop offset="100%" stopColor="var(--accent-primary)" stopOpacity="0" />
            </linearGradient>
          </defs>

          {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
            // These are always set when there are points
            const minValue = chartData.minValue!;
            const maxValue = chartData.maxValue!;
            const value = maxValue === minValue
              ? minValue
              : Math.round(minValue + ratio * (maxValue - minValue));
            const y = chartData.yScale!(value);

            return (
              <g key={ratio}>
                <line
                  x1={PADDING.left}
                  y1={y}
                  x2={WIDTH - PADDING.right}
                  y2={y}
                  stroke="var(--border-secondary)"
                  strokeDasharray="3,3"
                  opacity="0.5"
                />
                <text
                  x={PADDING.left - 10}
                  y={y + 4}
                  className={styles.axisLabel}
                  textAnchor="end"
                >
                  {cfg.formatValue(value)}
                </text>
              </g>
            );
          })}

          <path
            d={areaPath}
            fill={`url(#${gradientId})`}
          />

          <path
            d={linePath}
            fill="none"
            stroke="var(--accent-primary)"
            strokeWidth="2"
          />

          {points.map((sp, i) => {
            const isHovered = hoveredIndex === i;

            return (
              <g key={i}>
                {/* A bigger invisible circle so it's easier to hover */}
                <circle
                  cx={sp.x}
                  cy={sp.y}
                  r="12"
                  fill="transparent"
                  style={{ cursor: 'pointer' }}
                  onMouseEnter={() => setHoveredIndex(i)}
                  onMouseLeave={() => setHoveredIndex(null)}
                />
                <circle
                  cx={sp.x}
                  cy={sp.y}
                  r={isHovered ? 6 : pointRadius}
                  fill="var(--accent-primary)"
                  stroke="var(--bg-pure)"
                  strokeWidth="2"
                  style={{ pointerEvents: 'none' }}
                />
              </g>
            );
          })}

          {dateLabelIndices.map((pointIndex) => (
            <text
              key={pointIndex}
              x={points[pointIndex]!.x}
              y={HEIGHT - 10}
              className={styles.dateLabel}
              textAnchor="middle"
            >
              {formatDate(points[pointIndex]!.point.date)}
            </text>
          ))}
        </svg>

        {hovered && (
          <div
            className={styles.tooltip}
            style={{
              left: `${hovered.x + 10}px`,
              top: `${hovered.y - 10}px`
            }}
          >
            <div className={styles.tooltipDate}>
              {formatDate(hovered.point.date, true)}
            </div>
            <div className={styles.tooltipPrimary}>
              {cfg.formatTooltip(cfg.getValue(hovered.point)!)}
            </div>
            {hoveredOtherValue != null && (
              <div className={styles.tooltipSecondary}>
                {otherMetric.formatTooltip(hoveredOtherValue)}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default HistoryChart;
