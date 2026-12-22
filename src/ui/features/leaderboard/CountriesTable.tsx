import { audioManager } from '../../../core/managers/audioManager';
import { getCountryName } from '../../../lib/utils/locations';
import Flag from '../../shared/Flag';
import styles from './LeaderboardTable.module.css';
import type { CountryBoardRow } from '../../../core/query/leaderboards';

interface CountriesTableProps {
  countries: CountryBoardRow[];
  onSelectCountry: (countryCode: string) => void;
}

// The header and rows share this, so adding a column can't knock the table out of line
const GRID = styles.countriesGrid;

// Clicking a country opens the players board filtered to that country
function CountriesTable({ countries, onSelectCountry }: CountriesTableProps) {
  return (
    <>
      <div className={`${styles.tableHeader} ${GRID}`}>
        <div className={styles.headerRank}>#</div>
        <div className={styles.headerCountry}>Country</div>
        <div className={styles.headerPlayer}></div>
        <div className={styles.headerPP}>Total PP</div>
        <div className={`${styles.headerRankedScore} ${styles.colRankedScore}`}>Ranked score</div>
        <div className={`${styles.headerPlayCount} ${styles.colPlayCount}`}>Play count</div>
        <div className={`${styles.headerPlaytime} ${styles.colPlaytime}`}>Players</div>
      </div>

      <div className={styles.playerList}>
        {countries.map((country) => (
          <div
            key={country.countryCode}
            className={`${styles.playerRow} ${GRID}`}
            style={{ cursor: 'pointer' }}
            onClick={() => {
              audioManager.playButtonsound();
              onSelectCountry(country.countryCode);
            }}
          >
            <div className={styles.rank}>#{country.rank}</div>
            <div className={styles.countryFlag}>
              <Flag
                countryCode={country.countryCode}
                size="medium"
                title={getCountryName(country.countryCode)}
              />
            </div>
            <div className={styles.username}>{getCountryName(country.countryCode)}</div>
            <div className={styles.ppValue}>{country.totalPP.toLocaleString()}pp</div>
            <div className={`${styles.rankedScore} ${styles.colRankedScore}`}>{country.totalScore.toLocaleString()}</div>
            <div className={`${styles.rankedScore} ${styles.colPlayCount}`}>{country.totalPlayCount.toLocaleString()}</div>
            <div className={`${styles.playtime} ${styles.colPlaytime}`}>{country.playerCount.toLocaleString()}</div>
          </div>
        ))}
      </div>
    </>
  );
}

export default CountriesTable;
