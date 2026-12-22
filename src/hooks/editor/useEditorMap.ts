// The editor's map document and the open difficulty's timing points worked out from it
import { useState, useMemo } from 'react';
import { generateMapsetId, generateDifficultyId } from "../../lib/utils/idGenerator";
import { createDefaultLayers } from "../../core/systems/editor/compose/layerHelpers";
import type { SessionUser } from '../../core/services/auth';
import type { EditorMapData } from '../../core/systems/editor/editorDocument';
import type { TimingPoint } from '../../types/notes';

export const useEditorMap = (user: SessionUser | null | undefined) => {
  const [mapData, setMapData] = useState<EditorMapData>(() => {
    const mapsetId = generateMapsetId();
    const defaultDiffId = generateDifficultyId();

    return {
      mapsetId,
      metadata: {
        title: "",
        artist: "",
        creator: user?.profile?.username || "",
        description: "",
        tags: "",
        language: "instrumental",
        explicit: false,
        previewTime: -1,
        audioFile: null,
        backgroundFile: null,
        videoFile: null,
        videoStartTime: 0,
        duration: 0,
        audioInfo: null
      },
      difficulties: {
        [defaultDiffId]: {
          id: defaultDiffId,
          name: "Untitled Difficulty",
          overallDifficulty: 5,
          timingPoints: [{
            id: Date.now(),
            time: 0,
            bpm: 120,
            timeSignature: [4, 4]
          }],
          composedNotes: [],
          typingSections: [],
          customKeysEnabled: false,
          numberRowEnabled: false,
          spacebarEnabled: false,
          layersEnabled: false,
          layers: createDefaultLayers(),
          bookmarks: []
        }
      },
      currentDifficulty: defaultDiffId
    };
  });

  // Worked out each time, not stored, so the document stays the only copy
  // With no timing points it falls back to a single default one
  const currentTimingPoints = mapData.difficulties?.[mapData.currentDifficulty]?.timingPoints;
  const timingPoints = useMemo((): TimingPoint[] => currentTimingPoints ?? [{
    id: Date.now(),
    time: 0,
    bpm: 120,
    offset: 0,
    timeSignature: [4, 4]
  }], [currentTimingPoints]);

  return { mapData, setMapData, timingPoints };
};
