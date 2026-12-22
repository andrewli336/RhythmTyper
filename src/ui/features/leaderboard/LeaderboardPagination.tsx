import styles from './LeaderboardPagination.module.css';

interface LeaderboardPaginationProps {
  currentPage: number;
  totalPages: number;
  goToPage: (page: number) => void;
}

// `goToPage` handles checking the range and skipping when nothing changes
export default function LeaderboardPagination({ currentPage, totalPages, goToPage }: LeaderboardPaginationProps) {
  const nextPage = () => {
    if (currentPage < totalPages) {
      goToPage(currentPage + 1);
    }
  };

  const prevPage = () => {
    if (currentPage > 1) {
      goToPage(currentPage - 1);
    }
  };

  return (
    <div className={styles.paginationContainer}>
      <div className={styles.paginationControls}>
        <button
          className={styles.paginationButton}
          style={{
            opacity: currentPage === 1 ? 0.5 : 1,
            cursor: currentPage === 1 ? 'not-allowed' : 'pointer'
          }}
          onClick={prevPage}
          disabled={currentPage === 1}
        >
          ← Previous
        </button>

        <div className={styles.pageSelector}>
          <span className={styles.pageSelectorLabel}>Go to page:</span>
          <input
            type="number"
            min="1"
            max={totalPages}
            key={currentPage}
            defaultValue={currentPage}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                const input = e.target as HTMLInputElement;
                const page = parseInt(input.value);
                if (!isNaN(page) && page >= 1 && page <= totalPages) {
                  goToPage(page);
                } else {
                  // The DOM turns a number assigned to value into a string anyway
                  input.value = String(currentPage);
                }
              }
            }}
            onBlur={(e) => {
              if (e.target.value !== String(currentPage)) {
                e.target.value = String(currentPage);
              }
            }}
            className={styles.pageInput}
          />
          <span className={styles.pageInputSuffix}>/ {totalPages}</span>
        </div>

        <button
          className={styles.paginationButton}
          style={{
            opacity: currentPage === totalPages ? 0.5 : 1,
            cursor: currentPage === totalPages ? 'not-allowed' : 'pointer'
          }}
          onClick={nextPage}
          disabled={currentPage === totalPages}
        >
          Next →
        </button>
      </div>
    </div>
  );
}
