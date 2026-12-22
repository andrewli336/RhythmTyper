// The editor's UI state (hover, the focused field, upload progress), kept out of the
// document and its undo history
import { useState } from 'react';
import type { UploadProgress } from '../../core/systems/editor/export/mapUploadHelpers';
import type { InputValues } from '../../core/systems/editor/setup/hitsoundDownloadHelpers';

export function useEditorSession() {
  const [hoveredElement, setHoveredElement] = useState<string | null>(null);
  const [inputFocus, setInputFocus] = useState<string | null>(null);
  const [inputValues, setInputValues] = useState<InputValues>({});

  const [uploadProgress, setUploadProgress] = useState<UploadProgress>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadedSuccessfully, setUploadedSuccessfully] = useState(false);

  return {
    hoveredElement, setHoveredElement, inputFocus, setInputFocus, inputValues, setInputValues,
    uploadProgress, setUploadProgress, isUploading, setIsUploading, uploadedSuccessfully, setUploadedSuccessfully,
  };
}
