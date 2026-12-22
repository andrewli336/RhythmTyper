// Editor uploads: the checks before one starts, and handling the result
import type { TimingPoint } from '../../../../types/notes';
import type { EditorMapData } from '../editorDocument';
import type { Screen } from '../../../navigation/navigationStack';

// silent means it was refused without telling the user, because an upload is already running
type UploadValidation = { valid: true } | { valid: false; message?: string; silent?: boolean };

// The upload overlay's state, or null when it's hidden
export type UploadProgress = { progress?: number; stage?: string; message: string } | null;
type SetUploadProgress = (progress: UploadProgress) => void;

const refuse = (message: string): UploadValidation => ({ valid: false, message });

export function validateMapUpload(
  uploadingRef: { current: boolean }, isUploading: boolean, offlineDetector: { isOffline: () => boolean },
  auth: { currentUser: unknown }, mapData: EditorMapData
): UploadValidation {
  if (uploadingRef.current || isUploading) return { valid: false, silent: true };
  if (offlineDetector.isOffline()) return refuse('Cannot upload maps while offline. Please check your internet connection.');
  if (!auth.currentUser) return refuse('Please log in to upload maps');
  if (!mapData.metadata.title || !mapData.metadata.artist) return refuse('Please fill in the song title and artist before uploading');
  // The mapset needs its own background, since a difficulty's "Own files" one doesn't count
  if (!mapData.metadata.backgroundFile) return refuse('Please select a mapset background before uploading');

  const difficulties = Object.values(mapData.difficulties);
  // Bursts are kept apart from the notes, but the server counts them like any note
  if (!difficulties.some(diff => (diff.composedNotes?.length || 0) > 0 || (diff.bursts?.length || 0) > 0 || (diff.typingSections?.length || 0) > 0)) {
    return refuse('Please compose some notes or typing sections before uploading');
  }
  const diffNames = difficulties.map(d => d.name?.toLowerCase());
  if (new Set(diffNames).size !== diffNames.length) return refuse('Map cannot have multiple difficulties with the same name');
  return { valid: true };
}

export function prepareUploadData(mapData: EditorMapData, timingPoints: TimingPoint[] | null | undefined): EditorMapData {
  return { ...mapData, timingPoints: timingPoints && timingPoints.length > 0 ? timingPoints : undefined };
}

function endUpload(setUploadProgress: SetUploadProgress, uploadingRef: { current: boolean }, setIsUploading: (uploading: boolean) => void): void {
  setUploadProgress(null);
  uploadingRef.current = false;
  setIsUploading(false);
}

export function handleUploadSuccess(
  onNavigate: ((screen: Screen) => void) | null | undefined, setUploadProgress: SetUploadProgress, uploadingRef: { current: boolean },
  setIsUploading: (uploading: boolean) => void, setUploadedSuccessfully?: ((uploaded: boolean) => void) | null
): void {
  endUpload(setUploadProgress, uploadingRef, setIsUploading);
  // Skips the unsaved-changes warning when you navigate away
  setUploadedSuccessfully?.(true);
  if (onNavigate) setTimeout(() => onNavigate('browse'), 3000);
}

export function handleUploadFailure(setUploadProgress: SetUploadProgress, uploadingRef: { current: boolean }, setIsUploading: (uploading: boolean) => void): void {
  alert('Failed to upload map. Please try again.');
  endUpload(setUploadProgress, uploadingRef, setIsUploading);
}

export function handleUploadError(error: unknown, setUploadProgress: SetUploadProgress, uploadingRef: { current: boolean }, setIsUploading: (uploading: boolean) => void): void {
  console.error(error);
  const errorMessage = (error as Error).message || '';
  const isTokenExpired = /[Tt]oken has expired|id-token-expired/.test(errorMessage);
  alert(isTokenExpired
    ? 'Your session has expired. Please save your map and refresh the page to try uploading again.'
    : `Upload failed: ${(error as Error).message}`);
  endUpload(setUploadProgress, uploadingRef, setIsUploading);
}
