import styles from './profileTabs.module.css';
import { formatPlayTime, formatNumber } from "../../../lib/utils/ui/formatStats";
import ActivityHeatmap from './ActivityHeatmap';
import HistoryChart from './HistoryChart';
import type { UserProfile } from '../../../core/query/profile';

interface ChartsTabProps {
  profileData: Pick<UserProfile, 'rankHistory' | 'playCount' | 'playTime'> | null | undefined;
  loadingCharts: boolean;
  // GET /v2/stats/:userId/charts, passed straight to ActivityHeatmap as it comes back
  chartData: unknown;
}

export default function ChartsTab({ profileData, loadingCharts, chartData }: ChartsTabProps) {
  const rankHistory = profileData?.rankHistory || [];

  return (
    <div className={styles.tabContent}>
      <div className={styles.chartsContainer}>
        <div className={styles.chartSection}>
          <HistoryChart data={rankHistory} metric="rank" title="Rank over time" />
        </div>

        <div className={styles.chartSection}>
          <HistoryChart data={rankHistory} metric="pp" title="Performance over time" />
        </div>

        <div className={styles.chartSection}>
          {loadingCharts || !chartData ? (
            <>
              <h3 className={styles.sectionTitle}>Activity Heatmap</h3>
              <div className={styles.chartWrapper}>
                {loadingCharts ? (
                  <div className={styles.chartLoading}>Loading activity data...</div>
                ) : (
                  <div className={styles.noData}>No activity data available</div>
                )}
              </div>
            </>
          ) : (
            <div className={styles.chartWrapper}>
              <ActivityHeatmap data={chartData} title="Activity Heatmap" />
            </div>
          )}
          <div className={styles.chartInfo}>
            Total Plays: {formatNumber(profileData?.playCount)}<br />
            Total Time: {formatPlayTime(profileData?.playTime)}
          </div>
        </div>
      </div>
    </div>
  );
}
