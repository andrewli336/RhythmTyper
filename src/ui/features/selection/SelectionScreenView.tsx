import { resolveDifficulty } from './selectionHelpers';
import ModsPanel from './ModsPanel';
import CollectionsPanel from './CollectionsPanel';
import TopBar from '../../shared/TopBar';
import LoginModal from '../../shared/LoginModal';
import ScoreDetailsOverlay from '../../shared/ScoreDetailsOverlay';
import MapContextMenu from './MapContextMenu';
import type { ExportableScore } from '../../../core/systems/database/rtrFile';
import type { SelectionBoardRow } from '../../../hooks/selection/useScoreManagement';
import type { SelectionScope } from '../../../hooks/selection/selectionScope';

type SelectionScreenViewProps = Pick<SelectionScope,
  'canvasRef' | 'hoveredElement' | 'user' | 'selectedMap' | 'selectedRenderDifficulty' | 'selectedDifficulty'
  | 'selectedSongDifficulty' | 'handleNavigation' | 'onNavigate' | 'onStartReplay' | 'saveCurrentView'
  | 'openColorSkin' | 'openCustomLayout' | 'keyboardModals' | 'contextMenu' | 'setContextMenu' | 'scrollOffset'
  | 'handleDeleteMap' | 'showMods' | 'setShowMods' | 'restrictedMods' | 'showCollections' | 'setShowCollections'
  | 'collectionsMap' | 'setCollectionsMap' | 'showScoreOverlay' | 'setShowScoreOverlay' | 'selectedScore'
  | 'setSelectedScore' | 'leaderboardScores' | 'showLoginModal' | 'setShowLoginModal'>;

// Song select's DOM: the TopBar, the canvas and the panels, menus and modals over it
const SelectionScreenView = ({
  canvasRef, hoveredElement, user, selectedMap, selectedRenderDifficulty,
  selectedDifficulty, selectedSongDifficulty, handleNavigation, onNavigate, onStartReplay,
  saveCurrentView, openColorSkin, openCustomLayout, keyboardModals, contextMenu,
  setContextMenu, scrollOffset, handleDeleteMap, showMods, setShowMods, restrictedMods,
  showCollections, setShowCollections, collectionsMap, setCollectionsMap,
  showScoreOverlay, setShowScoreOverlay, selectedScore, setSelectedScore,
  leaderboardScores, showLoginModal, setShowLoginModal
}: SelectionScreenViewProps) => {
  const closeScoreOverlay = () => {
    setShowScoreOverlay(false);
    setSelectedScore(null);
  };

  return (
    <>
      <TopBar
        onNavigate={handleNavigation}
        onAuthOpen={() => setShowLoginModal(true)}
        currentScreen="mapSelection"
        onColorSkinOpen={openColorSkin}
        onCustomLayoutOpen={openCustomLayout}
        user={user}
        selectedMapOnlineOffset={selectedMap ? (selectedMap.onlineOffset ?? 0) : null}
        selectedMapsetId={selectedMap?.mapsetId ?? null}
      />
      <canvas
        ref={canvasRef}
        style={{
          width: '100vw',
          height: '100vh',
          display: 'block',
          cursor: hoveredElement ? 'pointer' : 'default',
          touchAction: 'none'
        }}
      />

      <MapContextMenu
        contextMenu={contextMenu}
        scrollOffset={scrollOffset}
        onClose={() => setContextMenu(null)}
        onDeleteMap={handleDeleteMap}
        onOpenInEditor={(editorData) => onNavigate('editor', editorData)}
        onOpenCollections={(map) => {
          setCollectionsMap(map);
          setShowCollections(true);
        }}
      />

      {keyboardModals}

      <ModsPanel
        isOpen={showMods}
        onClose={() => setShowMods(false)}
        restrictedMods={restrictedMods}
        difficulty={selectedSongDifficulty}
      />

      <CollectionsPanel
        isOpen={showCollections}
        onClose={() => setShowCollections(false)}
        map={collectionsMap}
      />

      {showScoreOverlay && selectedScore && (
        <ScoreDetailsOverlay
          score={selectedScore}
          map={selectedMap}
          difficulty={resolveDifficulty(selectedMap, selectedRenderDifficulty, selectedDifficulty)}
          onClose={closeScoreOverlay}
          onNavigateToProfile={(userId: string) => {
            closeScoreOverlay();
            handleNavigation('profile', { userId: userId });
          }}
          onViewReplay={(score: SelectionBoardRow | null) => {
            closeScoreOverlay();
            // Only use replayId, with no fallback
            if (score && score.replayId) {
              // This leaves without handleNavigation, so we save the view ourselves
              // Otherwise quitting the replay would return to an old view
              saveCurrentView();
              onStartReplay({
                replayHash: score.replayId,
                mapsetId: score.mapsetId,
                score,
                // The board the replay was opened from, so the in-game
                // leaderboard shows the same rows as a normal play
                leaderboardScores
              });
            }
          }}
          onExportReplay={async (score: SelectionBoardRow) => {
            try {
              const { exportScoreAsRtr } = await import('../../../core/systems/database/rtrFile');
              // The board's rows have the selected map's mapsetId and difficulty name on them
              await exportScoreAsRtr(score as ExportableScore, { map: selectedMap as { songName?: string } | null });
            } catch (error) {
              console.error(error);
              alert('Failed to export replay: ' + (error as Error).message);
            }
          }}
        />
      )}

      <LoginModal
        isOpen={showLoginModal}
        onClose={() => setShowLoginModal(false)}
      />
    </>
  );
};

export default SelectionScreenView;
