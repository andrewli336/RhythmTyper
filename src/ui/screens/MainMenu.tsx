import { useState, useEffect } from "react";
import { logout } from "../../core/services/auth";
import { audioManager } from "../../core/managers/audioManager";
import { backgroundMusicManager } from "../../core/managers/backgroundMusicManager";
import { COLORS } from "../../constants/uiConstants";
import TopBar from "../shared/TopBar";
import AnimatedLogo from "../shared/AnimatedLogo";
import LoginModal from "../shared/LoginModal";
import { useSettingsCategories } from '../../hooks/useSetting';
import styles from "./MainMenu.module.css";
import { useKeyboardCustomization } from '../../hooks/settings/useKeyboardCustomization';
import type { CSSProperties } from "react";
import type { SessionUser } from "../../core/services/auth";
import type { NavigateTo } from "../../hooks/navigation/useNavigation";
import type { Screen } from "../../core/navigation/navigationStack";
import { DISCORD_INVITE_URL, GITHUB_URL } from "../../config";

interface MainMenuProps {
  user: SessionUser | null;
  onNavigate: NavigateTo;
  error: string;
  success: string;
  setError: (message: string) => void;
  setSuccess: (message: string) => void;
}

const SOCIAL_LINKS = [
  {
    href: DISCORD_INVITE_URL,
    className: 'discord',
    path: 'M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515a.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0a12.64 12.64 0 0 0-.617-1.25a.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057a19.9 19.9 0 0 0 5.993 3.03a.078.078 0 0 0 .084-.028a14.09 14.09 0 0 0 1.226-1.994a.076.076 0 0 0-.041-.106a13.107 13.107 0 0 1-1.872-.892a.077.077 0 0 1-.008-.128a10.2 10.2 0 0 0 .372-.292a.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127a12.299 12.299 0 0 1-1.873.892a.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028a19.839 19.839 0 0 0 6.002-3.03a.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419c0-1.333.956-2.419 2.157-2.419c1.21 0 2.176 1.096 2.157 2.42c0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419c0-1.333.955-2.419 2.157-2.419c1.21 0 2.176 1.096 2.157 2.42c0 1.333-.946 2.418-2.157 2.418z',
  },
  {
    href: 'https://www.reddit.com/r/RhythmTyper/',
    className: 'reddit',
    path: 'M12 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0zm5.01 4.744c.688 0 1.25.561 1.25 1.249a1.25 1.25 0 0 1-2.498.056l-2.597-.547-.8 3.747c1.824.07 3.48.632 4.674 1.488.308-.309.73-.491 1.207-.491.968 0 1.754.786 1.754 1.754 0 .716-.435 1.333-1.01 1.614a3.111 3.111 0 0 1 .042.52c0 2.694-3.13 4.87-7.004 4.87-3.874 0-7.004-2.176-7.004-4.87 0-.183.015-.366.043-.534A1.748 1.748 0 0 1 4.028 12c0-.968.786-1.754 1.754-1.754.463 0 .898.196 1.207.49 1.207-.883 2.878-1.43 4.744-1.487l.885-4.182a.342.342 0 0 1 .14-.197.35.35 0 0 1 .238-.042l2.906.617a1.214 1.214 0 0 1 1.108-.701zM9.25 12C8.561 12 8 12.562 8 13.25c0 .687.561 1.248 1.25 1.248.687 0 1.248-.561 1.248-1.249 0-.688-.561-1.249-1.249-1.249zm5.5 0c-.687 0-1.248.561-1.248 1.25 0 .687.561 1.248 1.249 1.248.688 0 1.249-.561 1.249-1.249 0-.687-.562-1.249-1.25-1.249zm-5.466 3.99a.327.327 0 0 0-.231.094.33.33 0 0 0 0 .463c.842.842 2.484.913 2.961.913.477 0 2.105-.056 2.961-.913a.361.361 0 0 0 .029-.463.33.33 0 0 0-.464 0c-.547.533-1.684.73-2.512.73-.828 0-1.979-.196-2.512-.73a.326.326 0 0 0-.232-.095z',
  },
  {
    href: 'https://www.youtube.com/@RhythmTyper',
    className: 'youtube',
    path: 'M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z',
  },
  {
    href: GITHUB_URL,
    className: 'github',
    path: 'M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12',
  },
];

const NAV_BUTTONS: { label: string; screen: Screen; gradient: string }[] = [
  { label: 'Multiplayer', screen: 'multiplayerLobby', gradient: COLORS.menuButtons.multiplayer.gradient },
  { label: 'Browse', screen: 'browse', gradient: COLORS.menuButtons.browse.gradient },
  { label: 'Editor', screen: 'editor', gradient: COLORS.menuButtons.editor.gradient },
  { label: 'Rankings', screen: 'leaderboards', gradient: COLORS.menuButtons.rankings.gradient },
];

// Goes to song select, where a player without a profile plays as a guest
const startPlaying = (user: SessionUser | null, setSuccess: (message: string) => void, onNavigate: NavigateTo) => {
  if (!user?.profile?.username) {
    setSuccess("Playing as guest!");
    setTimeout(() => setSuccess(""), 2000);
  }
  onNavigate("mapSelection");
};

function MainMenu({ user, onNavigate, error, success, setError, setSuccess }: MainMenuProps) {
  const { openColorSkin, openCustomLayout, modals: keyboardModals } =
    useKeyboardCustomization();
  const settings = useSettingsCategories('keybinds', 'ui');
  const [showLoginModal, setShowLoginModal] = useState(false);

  useEffect(() => {
    const initAudio = async () => {
      try {
        await audioManager.init();
      } catch (error) {
        console.error(error);
      }
    };

    void initAudio();
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') {
        return;
      }

      const pauseKey = settings.keybinds.pause;
      const selectKey = settings.keybinds.select;

      if (e.key === selectKey) {
        e.preventDefault();
        startPlaying(user, setSuccess, onNavigate);
        return;
      }

      // Toggles the music (pause/resume)
      if (e.key.toLowerCase() === pauseKey.toLowerCase()) {
        e.preventDefault();
        if (backgroundMusicManager.currentAudio) {
          if (backgroundMusicManager.currentAudio.paused) {
            backgroundMusicManager.resume();
          } else {
            backgroundMusicManager.pause();
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [settings.keybinds.pause, settings.keybinds.select, user, onNavigate, setSuccess]);

  const handleLogout = async () => {
    const confirmed = window.confirm("Are you sure you want to log out?");

    if (!confirmed) {
      return; // They cancelled, so don't log out
    }

    try {
      await logout();
    } catch {
      setError("Logout failed");
    }
  };

  const handlePlayClick = () => {
    audioManager.playButtonsound();
    startPlaying(user, setSuccess, onNavigate);
  };

  const scaleStyle = {
    '--ui-scale': settings.ui.scale
  } as CSSProperties;

  return (
    <>
      <TopBar
        onNavigate={onNavigate}
        currentScreen="menu"
        onColorSkinOpen={openColorSkin}
        onCustomLayoutOpen={openCustomLayout}
        onAuthOpen={() => setShowLoginModal(true)}
        user={user}
      />
      <div className={styles.content} style={scaleStyle}>
        <div className={styles.mainContainer}>
          <div className={styles.leftSection}>
            {/* On small screens logoFit fixes the canvas width and zooms it to fit a phone */}
            <div className={styles.logoFit}>
              <div className={styles.logoContainer} style={{
                transform: `scale(${settings.ui.scale})`,
                marginLeft: `${(settings.ui.scale - 1) * 400}px`,
                marginRight: `${(settings.ui.scale - 1) * 400}px`,
              }}>
                <AnimatedLogo key={settings.ui.scale} />
              </div>
            </div>
            <div className={styles.socialIcons}>
              {SOCIAL_LINKS.map(({ href, className, path }) => (
                <a
                  key={className}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`${styles.socialIcon} ${styles[className]}`}
                >
                  <svg width={24 * settings.ui.scale} height={24 * settings.ui.scale} viewBox="0 0 24 24" fill="currentColor">
                    <path d={path} />
                  </svg>
                </a>
              ))}
            </div>
          </div>

          <div className={styles.rightSection}>
            {error && <div className={styles.error}>{error}</div>}
            {success && <div className={styles.success}>{success}</div>}

            <div className={styles.buttons}>
              <button
                className={styles.button}
                style={{ background: COLORS.menuButtons.play.gradient }}
                onClick={handlePlayClick}
              >
                Play
              </button>

              {NAV_BUTTONS.map(({ label, screen, gradient }) => (
                <button
                  key={screen}
                  className={styles.button}
                  style={{ background: gradient }}
                  onClick={() => {
                    audioManager.playButtonsound();
                    onNavigate(screen);
                  }}
                >
                  {label}
                </button>
              ))}

              {/* Goes by the profile, not the Firebase session, so someone
                 mid-signup or verifying still has a way back into the modal */}
              {user?.profile?.username ? (
                <button
                  className={styles.button}
                  style={{ background: COLORS.menuButtons.logout.gradient }}
                  onClick={() => {
                    audioManager.playButtonsound();
                    void handleLogout();
                  }}
                >
                  Log Out
                </button>
              ) : (
                <button
                  className={styles.button}
                  style={{ background: COLORS.menuButtons.login.gradient }}
                  onClick={() => {
                    audioManager.playButtonsound();
                    setShowLoginModal(true);
                  }}
                >
                  Login / Sign Up
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {keyboardModals}

      <LoginModal
        isOpen={showLoginModal}
        onClose={() => setShowLoginModal(false)}
      />
    </>
  );
}

export default MainMenu;