// The selection screen's Upload button: .rtm/.zip (a local map) or .rtr/.json (importing a replay)
import { mapLoader } from '../../core/systems/maps/mapLoader';
import { eventBus, EVENTS } from '../../lib/utils/eventBus';

const playUploadSound = () => {
  import('../../core/managers/soundManager').then(({ soundManager }) => {
    soundManager.playButtonsound();
  }).catch((error) => console.error(error));
};

export async function handleSelectionFileUpload(
  file: File, { setUploadedMapId, onMapDownloaded }: { setUploadedMapId: (mapsetId: string) => void; onMapDownloaded?: () => void }
): Promise<void> {
  // .rtr is plain JSON, so .json is accepted too and the contents decide what it is
  // A file that isn't a replay is ignored without an error
  const fileName = file.name.toLowerCase();
  if (fileName.endsWith('.rtr') || fileName.endsWith('.json')) {
    try {
      const { importRtrFile } = await import('../../core/systems/database/rtrFile');
      const result = await importRtrFile(file);

      if (result.status === 'imported') {
        eventBus.emit(EVENTS.LOCAL_SCORES_UPDATED, {
          mapsetId: result.mapsetId,
          difficultyName: result.difficultyName
        });
        playUploadSound();
      } else {
        console.warn(file.name);
      }
    } catch (error) {
      console.warn(error);
    }
    return;
  }

  try {
    const mapsetId = 'local_' + Date.now() + '_' + Math.random().toString(36).slice(2, 11);

    await mapLoader.saveDownloadedMap(file, mapsetId, {
      status: 'local',
      ranked: false
    });

    eventBus.emit(EVENTS.MAP_DOWNLOADED, { mapsetId });

    setUploadedMapId(mapsetId);

    if (onMapDownloaded) {
      onMapDownloaded();
    }

    playUploadSound();
  } catch (error) {
    console.error(error);
    alert('Failed to upload map: ' + (error as Error).message);
  }
}
