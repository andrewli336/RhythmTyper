import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import api from "../../core/services/api";
import { userProfileQuery } from "../../core/query/profile";
import { eventBus, EVENTS } from "../../lib/utils/eventBus";
import { profilePictureCache } from "../../core/query/profilePictures";
import { forceRefreshAuthUser } from "../../core/services/auth";
import type { ChangeEvent, Dispatch, SetStateAction } from 'react';
import type { SetProfileData } from './useProfileData';
import type { UserProfile } from '../../core/query/profile';

export interface UseProfileMediaResult {
  uploadingPicture: boolean;
  previewImage: string | null;
  isEditingDescription: boolean;
  profileDescription: string;
  tempDescription: string;
  setIsEditingDescription: Dispatch<SetStateAction<boolean>>;
  setTempDescription: Dispatch<SetStateAction<string>>;
  handleProfilePictureChange: (event: ChangeEvent<HTMLInputElement>) => Promise<void>;
  handleDescriptionSave: () => Promise<void>;
}

export function useProfileMedia(
  displayUserId: string,
  user: { uid: string } | null | undefined,
  profileData: UserProfile | null,
  setProfileData: SetProfileData,
): UseProfileMediaResult {
  const queryClient = useQueryClient();
  const [uploadingPicture, setUploadingPicture] = useState(false);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [isEditingDescription, setIsEditingDescription] = useState(false);
  const profileDescription = profileData?.profileDescription || '';
  const [tempDescription, setTempDescription] = useState('');

  const handleProfilePictureChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files![0];
    if (!file) return;

    if (!user || user.uid !== displayUserId) {
      alert('You can only change your own profile picture');
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      alert('Image must be less than 2MB');
      return;
    }

    if (!file.type.match(/^image\/(png|jpeg|jpg|gif|webp)$/)) {
      alert('Please select a valid image file (PNG, JPEG, GIF, or WebP)');
      return;
    }

    setUploadingPicture(true);

    const img = new Image();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;

    img.onload = async () => {
      try {
        const size = Math.min(img.width, img.height);
        const x = (img.width - size) / 2;
        const y = (img.height - size) / 2;

        canvas.width = 400;
        canvas.height = 400;

        ctx.drawImage(img, x, y, size, size, 0, 0, 400, 400);

        // The data URL is only for the optimistic preview, and the upload sends the raw bytes
        setPreviewImage(canvas.toDataURL('image/jpeg', 0.9));

        const imageBlob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob(
            (blob) => blob ? resolve(blob) : reject(new Error('Failed to encode image')),
            'image/jpeg',
            0.9
          );
        });

        const data = await api.uploadProfilePicture(imageBlob);

        if (!data?.profilePictureUrl) {
          throw new Error('No profile picture URL returned from upload');
        }

        // The upload already saved the URL as the avatar
        // Wait for the refetch it caused, then use the upload response's URL
        await queryClient.fetchQuery({ ...userProfileQuery(displayUserId), staleTime: 0 });
        setProfileData(prev => prev && ({ ...prev, profilePictureUrl: data.profilePictureUrl }));

        setPreviewImage(null);

        profilePictureCache.invalidateUser(displayUserId);

        eventBus.emit(EVENTS.PROFILE_UPDATED, {
          userId: displayUserId,
          profilePictureUrl: data.profilePictureUrl
        });

        // Own profile only: refresh the auth state so the picture shows everywhere
        await forceRefreshAuthUser();
      } catch {
        alert('Failed to upload profile picture');
        setPreviewImage(null);
      } finally {
        setUploadingPicture(false);
      }
    };

    // A file with an image type that doesn't decode would leave the upload spinning
    const failToRead = () => {
      alert('Failed to read that image');
      setUploadingPicture(false);
    };
    img.onerror = failToRead;

    const reader = new FileReader();
    reader.onerror = failToRead;
    reader.onload = (e) => {
      img.src = e.target!.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleDescriptionSave = async () => {
    try {
      if (!user || user.uid !== displayUserId) {
        alert('You can only edit your own profile');
        return;
      }

      // This invalidates the profile, which refetches, and it's shown straight away in the meantime
      await api.updateProfileDescription(tempDescription);
      setProfileData(prev => prev && ({ ...prev, profileDescription: tempDescription }));
      setIsEditingDescription(false);
    } catch (error) {
      console.error(error);
      alert('Failed to update description');
    }
  };

  return {
    uploadingPicture, previewImage, isEditingDescription, profileDescription,
    tempDescription, setIsEditingDescription, setTempDescription,
    handleProfilePictureChange, handleDescriptionSave
  };
}
