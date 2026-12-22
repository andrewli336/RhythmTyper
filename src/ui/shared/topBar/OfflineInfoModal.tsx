import { audioManager } from "../../../core/managers/audioManager";
import { Icon } from '../Icon';
import styles from './OfflineInfoModal.module.css';
import { DISCORD_INVITE_URL } from '../../../config';
import { useModalDismiss } from '../../../hooks/useModalDismiss';

interface OfflineInfoModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const OfflineInfoModal = ({ isOpen, onClose }: OfflineInfoModalProps) => {
  const backdrop = useModalDismiss(isOpen, onClose);
  if (!isOpen) return null;

  return (
    <div
      className={styles.overlay}
      {...backdrop}
      onClick={(e) => e.stopPropagation()}
      onMouseMove={(e) => e.stopPropagation()}
    >
      <div className={styles.modal}>
        <button
          className={styles.closeButton}
          onClick={() => {
            audioManager.playButtonsound();
            onClose();
          }}
        >
          <Icon name="close" />
        </button>

        <h2 className={styles.title}>Connection Unavailable</h2>

        <div className={styles.content}>
          <p className={styles.description}>
            Refresh the page to check again. For more information, check the Discord:
          </p>

          <a
            href={DISCORD_INVITE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.discordLink}
            onClick={() => audioManager.playButtonsound()}
          >
            Join Discord Server
          </a>
        </div>
      </div>
    </div>
  );
};

export default OfflineInfoModal;
