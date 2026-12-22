// Media uploads in the editor: .osz, .rtm, audio, background, video and hitsounds

import { useCallback } from 'react';
import {
  handleRtmUpload as handleRtmUploadCore,
  handleOszUpload as handleOszUploadCore
} from "../../core/systems/maps/fileUploadHandlers";
import {
  handleAudioUpload as handleAudioUploadCore,
  handleBackgroundImageUpload as handleBackgroundImageUploadCore,
  handleVideoUpload as handleVideoUploadCore,
  AUDIO_ACCEPT,
  IMAGE_ACCEPT,
  VIDEO_ACCEPT
} from "../../core/systems/editor/setup/mediaUploadHelpers";
import * as hitsoundDownloadHelpers from "../../core/systems/editor/setup/hitsoundDownloadHelpers";
import { pickFile } from "../../lib/utils/pickFile";
import { removeEditorVideo } from "../../core/systems/editor/editorFiles";
import type { SessionUser } from "../../core/services/auth";
import type { EditorAudioState, EditorMapData, SetMapData, StateSetter } from "../../core/systems/editor/editorDocument";
import type { InputValues } from "../../core/systems/editor/setup/hitsoundDownloadHelpers";
import type { AudioUploadContext } from "../../core/systems/editor/setup/mediaUploadHelpers";
import type { SetupMediaHandlers } from "../../core/systems/editor/setup/setupClickHandler";
import type { SetupMode } from "../../core/systems/editor/setup/setupTabLayout";

interface MediaHandlersOptions {
  setupMode: SetupMode;
  mapData: EditorMapData;
  user: SessionUser | null | undefined;
  setMapData: SetMapData;
  setAudioState: StateSetter<EditorAudioState>;
  setInputValues: StateSetter<InputValues>;
  updateAudioTiming: AudioUploadContext['updateAudioTiming'];
}

export const useMediaHandlers = ({
  setupMode, mapData, user, setMapData, setAudioState, setInputValues,
  updateAudioTiming
}: MediaHandlersOptions) => {
  const handleRtmUpload = useCallback(async (file: File) => {
    try {
      await handleRtmUploadCore(file, {
        setMapData, setAudioState, user
      });
    } catch (error) {
      alert((error as Error).message);
    }
  }, [setMapData, setAudioState, user]);

  const handleOszUpload = useCallback(async (file: File) => {
    try {
      await handleOszUploadCore(file, {
        setMapData,
        setAudioState,
      });
    } catch (error) {
      alert((error as Error).message);
    }
  }, [setMapData, setAudioState]);

  const handleAudioUpload = useCallback(async (file: File) => {
    if (setupMode === 'choice') return;

    try {
      await handleAudioUploadCore(file, {
        setMapData, setAudioState, updateAudioTiming, mapData
      });
    } catch (error) {
      console.error(error);
      alert((error as Error).message);
    }
  }, [setupMode, setMapData, setAudioState, updateAudioTiming, mapData]);

  const handleBackgroundImageUpload = useCallback(async (file: File) => {
    try {
      await handleBackgroundImageUploadCore(file, {
        setMapData
      });
    } catch (error) {
      console.error(error);
      alert((error as Error).message);
    }
  }, [setMapData]);

  const handleVideoUpload = useCallback(async (file: File) => {
    try {
      await handleVideoUploadCore(file, {
        setMapData
      });
    } catch (error) {
      console.error(error);
      alert((error as Error).message);
    }
  }, [setMapData]);

  const handleVideoRemove = useCallback(() => {
    const confirmed = confirm('Are you sure you want to remove the video background?');
    if (!confirmed) return;

    setMapData(removeEditorVideo);
  }, [setMapData]);

  const handleHitsoundUpload = useCallback(async (file: File) => {
    try {
      const { default: hitsoundManager } = await import('../../core/managers/hitsoundManager');
      const result = await hitsoundManager.loadCustomHitsounds(file);

      if (result.success) {
        const message = result.loaded && result.total
          ? `Custom hitsounds loaded successfully! (${result.loaded}/${result.total} files)`
          : 'Custom hitsounds loaded successfully!';
        alert(message);
      } else {
        alert(`Failed to load custom hitsounds: ${result.error}`);
      }
    } catch (error) {
      console.error(error);
      if ((error as Error).message.includes('Failed to decode')) {
        alert('Some audio files could not be decoded. This may be due to browser compatibility issues with .ogg files. Please try using .wav or .mp3 format instead, or use a different browser.');
      } else {
        alert(`Failed to load custom hitsounds: ${(error as Error).message}`);
      }
    }
  }, []);

  const pickHitsoundZip = useCallback(() => {
    void pickFile('.zip,application/zip,application/x-zip-compressed').then(file => {
      if (file) void handleHitsoundUpload(file);
    });
  }, [handleHitsoundUpload]);

  const handleDownloadDefaultHitsounds = useCallback(async () => {
    await hitsoundDownloadHelpers.downloadDefaultHitsounds(setInputValues);
  }, [setInputValues]);

  const pickAudioFile = useCallback(() => {
    void pickFile(AUDIO_ACCEPT).then(file => {
      if (file) void handleAudioUpload(file);
    });
  }, [handleAudioUpload]);

  const pickBackgroundImage = useCallback(() => {
    void pickFile(IMAGE_ACCEPT).then(file => {
      if (file) void handleBackgroundImageUpload(file);
    });
  }, [handleBackgroundImageUpload]);

  const pickVideo = useCallback(() => {
    void pickFile(VIDEO_ACCEPT).then(file => {
      if (file) void handleVideoUpload(file);
    });
  }, [handleVideoUpload]);

  const handlers = {
    handleOszUpload, handleRtmUpload, handleAudioUpload, handleBackgroundImageUpload,
    handleVideoUpload, handleVideoRemove, handleDownloadDefaultHitsounds, pickAudioFile,
    pickBackgroundImage, pickVideo, pickHitsoundZip
  };
  return handlers satisfies SetupMediaHandlers;
};

export type MediaHandlers = ReturnType<typeof useMediaHandlers>;
