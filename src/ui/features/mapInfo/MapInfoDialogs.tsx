import { COLORS } from '../../../constants/uiConstants';
import { getStatusColor } from '../../../constants/mapStatus';
import { MAP_STATUS } from '../../../../shared/mapStatus';
// The difficulty preview borrows the Info tab's difficulty name and stats styles
import infoTabStyles from './MapInfoTab.module.css';
import dialogStyles from './MapInfoDialogs.module.css';
import type { ReactNode } from 'react';
import { useModalDismiss, type BackdropHandlers } from '../../../hooks/useModalDismiss';
import type { StatusActionKey } from '../../../hooks/mapInfo/statusActions';
import type { MapInfoDialog } from '../../../hooks/mapInfo/useMapActions';
import type { MapInfoMap } from '../../../hooks/mapInfo/useMapInfoData';

interface MapTitleProps {
  map: MapInfoMap;
}

// The wording and colour for a status change's dialog
interface StatusDialogText {
  title: string;
  question: string;
  previewLabel: string;
  extraMessage?: ReactNode;
  buttonText: string;
  buttonColor?: string;
}

interface StatusDialogProps extends StatusDialogText {
  map: MapInfoMap;
  action: StatusActionKey;
  onClose: () => void;
  backdrop: BackdropHandlers;
  onChangeStatus: (action: StatusActionKey) => void;
}

interface MapInfoDialogsProps {
  map: MapInfoMap;
  openDialog: MapInfoDialog;
  onClose: () => void;
  onChangeStatus: (action: StatusActionKey) => void;
  onDelete: () => void;
  isDeleting: boolean;
}

const styles = { ...infoTabStyles, ...dialogStyles };

function MapTitle({ map }: MapTitleProps) {
  return (
    <p className={styles.modalSubtitle}>
      {map.songName} - {map.artistName}
    </p>
  );
}

// One confirmation dialog per STATUS_ACTIONS key
function StatusDialog({ map, action, title, question, previewLabel, extraMessage, buttonText, buttonColor, onClose, backdrop, onChangeStatus }: StatusDialogProps) {
  return (
    <div className={styles.modalOverlay} {...backdrop}>
      <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
        <h2 className={styles.modalTitle}>{title}</h2>
        <MapTitle map={map} />
        <div className={styles.confirmationMessage}>
          <p>{question}</p>
          {extraMessage}
          <div className={styles.difficultyPreview}>
            <h4 className={styles.previewTitle}>Difficulties to be {previewLabel}:</h4>
            {map.difficulties!.map((diff) => (
              <div key={diff.name} className={styles.difficultyPreviewItem}>
                <span className={styles.difficultyName}>{diff.name}</span>
                <span className={styles.difficultyStats}>
                  {diff.starRating?.toFixed(2) || '?'}★ • OD{diff.overallDifficulty ?? '????'} • {diff.tapCount ?? diff.noteCount ?? 0} notes{(diff.catchCount || 0) > 0 ? ` • ${diff.catchCount} catch` : ''}
                </span>
              </div>
            ))}
          </div>
        </div>
        <div className={styles.modalButtons}>
          <button onClick={onClose} className={styles.cancelButton}>Cancel</button>
          <button onClick={() => onChangeStatus(action)} className={styles.confirmButton} style={buttonColor ? { backgroundColor: buttonColor } : undefined}>
            {buttonText}
          </button>
        </div>
      </div>
    </div>
  );
}

const muted = (text: ReactNode) => <p style={{ fontSize: '0.9rem', color: '#9ca3af', marginTop: '0.5rem' }}>{text}</p>;
const warning = (text: ReactNode) => <p style={{ fontSize: '0.9rem', color: '#ef4444', marginTop: '0.5rem' }}>{text}</p>;
const CLEARS_BOARD = 'Warning: The leaderboard will be cleared and the map will return to unranked status.';

function statusDialogProps(action: StatusActionKey, map: MapInfoMap): StatusDialogText | null {
  switch (action) {
    case 'rank': return { title: "Confirm ranking", question: "Are you sure you want to rank this map?", previewLabel: "ranked", buttonText: "Confirm ranking" };
    case 'unrank': return { title: "Confirm unranking", question: "Are you sure you want to unrank this map?", previewLabel: "unranked", buttonText: "Confirm unranking" };
    case 'qualify': return { title: "Confirm qualification", question: "Are you sure you want to qualify this map?", previewLabel: "qualified", extraMessage: muted('Qualified maps have leaderboards but plays do not count toward PP or top plays.'), buttonText: "Confirm qualification", buttonColor: getStatusColor(MAP_STATUS.QUALIFIED) };
    case 'disqualify': return { title: "Confirm disqualification", question: "Are you sure you want to disqualify this map?", previewLabel: "disqualified", extraMessage: warning(CLEARS_BOARD), buttonText: "Confirm disqualification", buttonColor: COLORS.warning };
    case 'love': return { title: "Confirm loved", question: "Are you sure you want to set this map as loved?", previewLabel: "loved", extraMessage: muted(<>Loved maps have leaderboards but plays do not count toward PP or top plays.{map.status === 'ranked' ? <span style={{ color: '#ef4444' }}> Warning: This will remove all existing top play entries and recalculate affected users' PP.</span> : null}</>), buttonText: "Confirm loved", buttonColor: getStatusColor(MAP_STATUS.LOVED) };
    case 'unlove': return { title: "Confirm unloved", question: "Are you sure you want to remove loved status from this map?", previewLabel: "unloved", extraMessage: warning(CLEARS_BOARD), buttonText: "Confirm unloved", buttonColor: getStatusColor(MAP_STATUS.LOVED) };
    default: return null;
  }
}

// Whichever confirmation `openDialog` asks for: delete, or a status change
export default function MapInfoDialogs({ map, openDialog, onClose, onChangeStatus, onDelete, isDeleting }: MapInfoDialogsProps) {
  // Cancel is disabled while a delete is running, so Escape and the backdrop are too
  const backdrop = useModalDismiss(openDialog !== null, onClose, !isDeleting);

  if (openDialog === 'delete') {
    return (
      <div className={styles.modalOverlay} {...backdrop}>
        <div className={styles.modalContent} onClick={(e) => e.stopPropagation()}>
          <h2 className={styles.modalTitle}>Confirm Deletion</h2>
          <MapTitle map={map} />

          <div className={styles.confirmationMessage}>
            <p className={styles.warningText}>
              Are you sure you want to delete this map?
            </p>
          </div>

          <div className={styles.modalButtons}>
            <button
              onClick={onClose}
              className={styles.cancelButton}
              disabled={isDeleting}
            >
              Cancel
            </button>
            <button
              onClick={onDelete}
              className={styles.deleteConfirmButton}
              disabled={isDeleting}
            >
              {isDeleting ? 'Deleting...' : 'Delete Map'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const props = openDialog ? statusDialogProps(openDialog, map) : null;
  if (!props) return null;
  return (
    <StatusDialog
      key={openDialog}
      map={map}
      action={openDialog!}
      {...props}
      onClose={onClose}
      backdrop={backdrop}
      onChangeStatus={onChangeStatus}
    />
  );
}
