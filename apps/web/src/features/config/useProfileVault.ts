import { useMemo } from 'react';
import { isPlaceholderUserName } from '../../lib/userName';
import { useWorkspace } from '../../state/WorkspaceContext';
import {
  applyProfileUpdatesToMarkdown,
  parseProfileMarkdown,
  type UserProfileData,
} from './profileMarkdown';

const DEFAULT_PROFILE_DOC_ID = 'profile.md';

export function useProfileVault() {
  const { config, vaultDocs, updateVaultDoc, updateConfig } = useWorkspace();

  const profileDoc = useMemo(
    () => vaultDocs.find((doc) => doc.filename === DEFAULT_PROFILE_DOC_ID),
    [vaultDocs]
  );

  const profileData = useMemo<UserProfileData>(() => {
    const parsed = parseProfileMarkdown(profileDoc?.content ?? '');
    const isPlaceholderName = isPlaceholderUserName(parsed.name);
    return {
      ...parsed,
      name: isPlaceholderName ? config.userName : parsed.name,
      timezone: parsed.timezone || config.timezone,
    };
  }, [profileDoc?.content, config.userName, config.timezone]);

  const saveProfileData = (next: UserProfileData) => {
    const nextMarkdown = applyProfileUpdatesToMarkdown(profileDoc?.content ?? '', next);
    updateVaultDoc(profileDoc?.id ?? DEFAULT_PROFILE_DOC_ID, nextMarkdown);

    const systemPatch: Partial<{ userName: string; timezone: string }> = {};
    if (next.name.trim() && next.name.trim() !== config.userName) {
      systemPatch.userName = next.name.trim();
    }
    if (next.timezone.trim() && next.timezone.trim() !== config.timezone) {
      systemPatch.timezone = next.timezone.trim();
    }
    if (Object.keys(systemPatch).length > 0) {
      updateConfig(systemPatch);
    }
  };

  return {
    profileDoc,
    profileData,
    saveProfileData,
  };
}
