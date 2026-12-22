import { useCallback } from 'react';
import { generateDifficultyId, generateUniqueId } from "../../lib/utils/idGenerator";
import { createDefaultLayers } from "../../core/systems/editor/compose/layerHelpers";
import { mapsetSongDifficulty, ensureMapsetSong } from "../../core/systems/editor/editorFiles";
import { normalizeBlocks } from "../../core/systems/notes/blocks";
import { isPointNote } from '../../../shared/noteKinds';
import { editorFeatureFlags } from "../../core/systems/editor/setup/customOptions";
import { burstsFromFileNotes } from "../../core/systems/editor/notes/burstEditing";
import { withoutBursts } from "../../../shared/bursts";
import type { CustomFlags, EditorDifficulty, EditorMapData, SetMapData, SetSelection } from "../../core/systems/editor/editorDocument";
import type { RtmFileNote, RtmFileTypingSection } from "../../core/systems/maps/rtmValidation";
import type { Bookmark, MapNote, MapTypingSection, Layer, TimingPoint } from "../../types/notes";

// A difficulty JSON file (Export's "Current difficulty") in ms, only checked to be an object
interface ImportedDifficulty extends CustomFlags {
  name?: string;
  difficultyName?: string;
  overallDifficulty?: number;
  od?: number;
  timingPoints?: TimingPoint[];
  notes?: RtmFileNote[];
  typingSections?: RtmFileTypingSection[];
  layersEnabled?: boolean;
  layers?: Layer[];
  bookmarks?: Bookmark[];
}

export function useDifficultyManagement(
  mapData: EditorMapData, setMapDataWithHistory: SetMapData, setSelectedNotes: SetSelection, setSelectedTypingSections: SetSelection,
  closeNameDialog: () => void
) {
  const createDifficulty = useCallback((name: string) => {
    if (!name?.trim()) return;

    const sanitizedName = name.trim();
    const newDiffId = generateDifficultyId();

    const existingDifficulty = Object.values(mapData.difficulties).find(
      diff => diff.name.toLowerCase() === sanitizedName.toLowerCase()
    );
    if (existingDifficulty) {
      alert(`A difficulty with this name already exists!`);
      return;
    }

    setMapDataWithHistory(prev => {
      const current = prev.difficulties[prev.currentDifficulty]!;
      return {
        ...prev,
        difficulties: {
          ...prev.difficulties,
          [newDiffId]: {
            id: newDiffId,
            name: sanitizedName,
            overallDifficulty: current.overallDifficulty ?? 5,
            // Taken from the mapset's song, since that's what a new difficulty is mapped to
            timingPoints: (mapsetSongDifficulty(prev.difficulties) ?? current).timingPoints || [],
            composedNotes: [],
            typingSections: [],
            customKeysEnabled: current.customKeysEnabled || false,
            numberRowEnabled: current.numberRowEnabled || false,
            spacebarEnabled: current.spacebarEnabled || false,
            catchNotesEnabled: false,
            blockNotesEnabled: false,
            mineNotesEnabled: false,
            layersEnabled: false,
            layers: createDefaultLayers(),
            bookmarks: [],
          }
        },
        currentDifficulty: newDiffId
      };
    });

    closeNameDialog();
  }, [mapData.difficulties, setMapDataWithHistory, closeNameDialog]);

  const renameDifficulty = useCallback((newName: string) => {
    if (!newName?.trim()) return;

    const sanitizedName = newName.trim();
    const currentId = mapData.currentDifficulty;

    const duplicate = Object.entries(mapData.difficulties).find(
      ([id, diff]) => id !== currentId && diff.name.toLowerCase() === sanitizedName.toLowerCase()
    );
    if (duplicate) {
      alert('Map cannot have multiple difficulties with the same name');
      return;
    }

    setMapDataWithHistory(prev => ({
      ...prev,
      difficulties: {
        ...prev.difficulties,
        [currentId]: {
          ...prev.difficulties[currentId]!,
          name: sanitizedName
        }
      }
    }));

    closeNameDialog();
  }, [mapData.currentDifficulty, mapData.difficulties, setMapDataWithHistory, closeNameDialog]);

  const deleteDifficulty = useCallback(() => {
    const currentId = mapData.currentDifficulty;
    const difficultyKeys = Object.keys(mapData.difficulties);

    if (difficultyKeys.length <= 1) {
      alert("Cannot delete the last difficulty!");
      return;
    }

    const currentName = mapData.difficulties[currentId]!.name;
    if (!confirm(`Are you sure you want to delete the "${currentName}" difficulty?`)) {
      return;
    }

    const remainingDifficulties = difficultyKeys.filter(id => id !== currentId);
    const nextDifficulty = remainingDifficulties[0];

    setMapDataWithHistory(prev => {
      const newDifficulties = { ...prev.difficulties };
      delete newDifficulties[currentId];

      return ensureMapsetSong({
        ...prev, difficulties: newDifficulties, currentDifficulty: nextDifficulty!
      });
    });
  }, [mapData.currentDifficulty, mapData.difficulties, setMapDataWithHistory]);

  const handleImportDifficulty = useCallback((importedFile: unknown) => {
    if (!importedFile || typeof importedFile !== 'object') {
      alert('Invalid difficulty file format');
      return;
    }
    const importedData = importedFile as ImportedDifficulty;

    const baseName = importedData.name || importedData.difficultyName || 'Imported';
    let finalName = baseName;
    let counter = 1;

    while (Object.values(mapData.difficulties).some(diff => diff.name.toLowerCase() === finalName.toLowerCase())) {
      finalName = `${baseName} (${counter})`;
      counter++;
    }

    const newDiffId = generateDifficultyId();

    const currentDiff = mapData.difficulties[mapData.currentDifficulty]!;

    // Imported times are in milliseconds, but the editor works in seconds
    let processedNotes: MapNote[] = [];
    if (importedData.notes) {
      processedNotes = normalizeBlocks(withoutBursts(importedData.notes).map((note, index) => {
        const noteId = note.id || `imported_${index}_${generateUniqueId()}`;

        const convertedNote = {
          ...note,
          id: noteId,
          placedAt: Date.now()
        };

        if (isPointNote(note) && note.time !== undefined) {
          convertedNote.startTime = note.time / 1000;
          // Tap notes don't get an endTime, because it breaks export
          delete convertedNote.time;
        }
        else if (note.type === 'hold') {
          if (note.startTime !== undefined) {
            convertedNote.startTime = note.startTime / 1000;
          }
          if (note.endTime !== undefined) {
            convertedNote.endTime = note.endTime / 1000;
          }
        }

        return convertedNote;
      })) as MapNote[];
    }

    const importedBursts = burstsFromFileNotes(importedData.notes);

    let processedTypingSections: MapTypingSection[] = [];
    if (importedData.typingSections) {
      processedTypingSections = importedData.typingSections.map(section => ({
        ...section,
        // Exported JSON drops the section ids, and selecting, moving and deleting by id need one
        id: section.id || generateUniqueId(),
        startTime: section.startTime! / 1000,
        endTime: section.endTime! / 1000
      }));
    }

    const newDifficulty: EditorDifficulty = {
      id: newDiffId,
      name: finalName,
      overallDifficulty: importedData.overallDifficulty ?? importedData.od ?? 0,
      timingPoints: importedData.timingPoints ?? currentDiff.timingPoints ?? [],
      composedNotes: processedNotes,
      typingSections: processedTypingSections,
      bursts: importedBursts,
      ...editorFeatureFlags([...processedNotes, ...importedBursts], importedData),
      layersEnabled: importedData.layersEnabled || false,
      layers: (Array.isArray(importedData.layers) && importedData.layers.length)
        ? importedData.layers
        : createDefaultLayers(),
      bookmarks: Array.isArray(importedData.bookmarks) ? importedData.bookmarks : [],
    };

    setMapDataWithHistory(prev => ({
      ...prev,
      difficulties: {
        ...prev.difficulties,
        [newDiffId]: newDifficulty
      },
      currentDifficulty: newDiffId
    }));

    alert(`Successfully imported difficulty: ${finalName}`);
  }, [mapData.difficulties, mapData.currentDifficulty, setMapDataWithHistory]);

  const switchDifficulty = useCallback((difficultyId: string) => {
    if (mapData.difficulties[difficultyId]) {
      setMapDataWithHistory(prev => ({
        ...prev,
        currentDifficulty: difficultyId
      }));

      setSelectedNotes(new Set());
      setSelectedTypingSections(new Set());
    }
  }, [mapData.difficulties, setMapDataWithHistory, setSelectedNotes, setSelectedTypingSections]);

  return { createDifficulty, renameDifficulty, deleteDifficulty, handleImportDifficulty, switchDifficulty };
}

export type DifficultyManagement = ReturnType<typeof useDifficultyManagement>;
