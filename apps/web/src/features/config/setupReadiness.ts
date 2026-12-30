import type { AppConfig } from '../../types/config';
import type { ConfigTab } from '../../types/navigation';
import type { UserProfileData } from './profileMarkdown';

export interface SetupReadinessItem {
  id: string;
  label: string;
  done: boolean;
  actionTab?: ConfigTab;
}

export function buildSetupReadiness(
  config: AppConfig,
  profileData: UserProfileData
): SetupReadinessItem[] {
  const hasName =
    profileData.name.trim().length > 0 && profileData.name.trim() !== 'User';
  const hasTimezone = profileData.timezone.trim().length > 0;
  const hasEmail =
    profileData.emails.length > 0 ||
    config.connectedAccounts.some(
      (acc) => acc.provider === 'Gmail' && acc.status === 'connected'
    );
  const hasWorkspace = config.connectedAccounts.some(
    (acc) => acc.provider === 'Local Workspace' && acc.status === 'connected'
  );

  return [
    { id: 'name', label: 'Your name', done: hasName },
    { id: 'tz', label: 'Timezone', done: hasTimezone },
    {
      id: 'email',
      label: 'Email / accounts',
      done: hasEmail,
      actionTab: 'accounts',
    },
    {
      id: 'ws',
      label: 'Local workspace',
      done: hasWorkspace,
      actionTab: 'accounts',
    },
  ];
}
