import { useEffect, useMemo, useState } from 'react';
import styles from './ActivityHeatmap.module.css';
import headerStyles from './HistoryChart.module.css';
import { heatmapViews, heatmapWeeks, type HeatmapDay } from './activityHeatmapRange';

// Draws the player's whole history one calendar year at a time (in UTC days)
const MAX_WIDTH = 800;

interface ActivityHeatmapProps {
  // Anything that isn't HeatmapData draws as no plays
  data: object;
  title: string;
}

const ActivityHeatmap = ({ data, title }: ActivityHeatmapProps) => {
  const views = useMemo(() => heatmapViews(data), [data]);
  const [selectedView, setSelectedView] = useState<number | null>(null);
  useEffect(() => { setSelectedView(null); }, [data]);
  // heatmapViews always includes the current year
  const view = views.includes(selectedView!) ? selectedView! : views[views.length - 1]!;

  const [hoveredDay, setHoveredDay] = useState<HeatmapDay | null>(null);
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 });

  const cellSize = 12;
  const cellGap = 2;
  const monthLabelHeight = 20;
  const dayLabelWidth = 30;

  const weeksData = useMemo(() => heatmapWeeks(data, view), [data, view]);

  const maxCount = useMemo(() => {
    let max = 1;
    for (const week of weeksData) {
      for (const day of week) if (day.inRange && day.count > max) max = day.count;
    }
    return max;
  }, [weeksData]);

  const selectView = (v: number) => {
    setHoveredDay(null);
    setSelectedView(v);
  };

  const getColor = (count: number, isFuture: boolean) => {
    if (isFuture) return 'var(--bg-secondary)';
    if (count === 0) return 'var(--border-secondary)';

    const intensity = Math.min(count / maxCount, 1);
    const hue = 142;
    const saturation = 60;
    const lightness = 25 + (intensity * 45);

    return `hsl(${hue}, ${saturation}%, ${lightness}%)`;
  };

  // Each month's label goes on the first week that has a drawn day from that month
  const monthLabels = useMemo(() => {
    const labels: { month: string; x: number }[] = [];
    let lastMonth = -1;

    weeksData.forEach((week, weekIndex) => {
      const firstDay = week.find(d => d.inRange);
      if (firstDay && firstDay.month !== lastMonth) {
        lastMonth = firstDay.month;
        labels.push({
          month: new Date(Date.UTC(2000, firstDay.month, 1))
            .toLocaleDateString(undefined, { month: 'short', timeZone: 'UTC' }),
          x: weekIndex * (cellSize + cellGap) + dayLabelWidth
        });
      }
    });

    return labels;
  }, [weeksData]);

  const chartWidth = dayLabelWidth + (weeksData.length * (cellSize + cellGap));
  const chartHeight = monthLabelHeight + (7 * (cellSize + cellGap));

  return (
    <div className={styles.container}>
      <div className={headerStyles.header}>
        <h3 className={headerStyles.title}>{title}</h3>
        {views.length > 1 && (
          <div className={headerStyles.rangeSelector}>
            {views.map(v => (
              <button
                key={v}
                type="button"
                className={`${headerStyles.rangeButton} ${v === view ? headerStyles.rangeButtonActive : ''}`}
                onClick={() => selectView(v)}
              >
                {v}
              </button>
            ))}
          </div>
        )}
      </div>
      <svg width={Math.min(chartWidth, MAX_WIDTH)} height={chartHeight} className={styles.svg}>
        {monthLabels.map((label, i) => (
          <text
            key={i}
            x={label.x}
            y={12}
            className={styles.monthLabel}
          >
            {label.month}
          </text>
        ))}

        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day, i) => (
          <text
            key={day}
            x={20}
            y={monthLabelHeight + (i * (cellSize + cellGap)) + cellSize / 2 + 3}
            className={styles.dayLabel}
          >
            {i % 2 === 1 ? day[0] : ''}
          </text>
        ))}

        {weeksData.map((week, weekIndex) => (
          week.map((day, dayIndex) => day.inRange && (
            <g key={`${weekIndex}-${dayIndex}`}>
              <rect
                x={dayLabelWidth + weekIndex * (cellSize + cellGap)}
                y={monthLabelHeight + dayIndex * (cellSize + cellGap)}
                width={cellSize}
                height={cellSize}
                fill={getColor(day.count, day.isFuture)}
                rx={2}
                className={`${styles.cell} ${day.isToday ? styles.todayCell : ''}`}
                onMouseEnter={(e) => {
                  if (!day.isFuture) {
                    setHoveredDay(day);
                    const rect = e.currentTarget.getBoundingClientRect();
                    setMousePos({ x: rect.left + rect.width / 2, y: rect.top - 5 });
                  }
                }}
                onMouseLeave={() => setHoveredDay(null)}
              />
            </g>
          ))
        ))}
      </svg>

      {hoveredDay && (
        <div
          className={styles.tooltip}
          style={{
            left: mousePos.x,
            top: mousePos.y,
            transform: 'translate(-50%, -100%)'
          }}
        >
          <div className={styles.tooltipDate}>
            {new Date(hoveredDay.date + 'T00:00:00Z').toLocaleDateString(undefined, {
              timeZone: 'UTC',
              weekday: 'short',
              month: 'short',
              day: 'numeric',
              year: 'numeric'
            })}
          </div>
          <div className={styles.tooltipCount}>
            {hoveredDay.count} {hoveredDay.count === 1 ? 'play' : 'plays'}
          </div>
        </div>
      )}

      <div className={styles.legend}>
        <span className={styles.legendLabel}>Less</span>
        {[0, 0.25, 0.5, 0.75, 1].map((intensity, i) => (
          <div
            key={i}
            className={styles.legendCell}
            style={{
              backgroundColor: intensity === 0
                ? 'var(--border-secondary)'
                : `hsl(142, 60%, ${25 + (intensity * 45)}%)`
            }}
          />
        ))}
        <span className={styles.legendLabel}>More</span>
      </div>
    </div>
  );
};

export default ActivityHeatmap;