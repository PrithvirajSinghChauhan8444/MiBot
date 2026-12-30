import React, { useState } from 'react';
import { Globe } from 'lucide-react';
import { toUserErrorMessage } from '../../api/errors';
import {
  getTelegramSetupStatus,
  type TelegramInstallJob,
  type TelegramSetupStatus,
} from '../../api/integrations';
import { TelegramInstallProgress } from './TelegramInstallProgress';
import { useTelegramCredentialJob } from './useTelegramInstallJob';

interface TelegramAppFormGuideProps {
  onSaved: (status: TelegramSetupStatus) => void;
  disabled?: boolean;
}

const GUIDE_ROWS = [
  ['App title', 'Me2 Assistant', 'At least 5 characters. Do not include the word “Telegram”.'],
  ['Short name', 'me2assistant', 'Alphanumeric, 5–32 characters.'],
  ['URL', 'Leave blank', 'Optional.'],
  ['Platform', 'Desktop', 'Select the Desktop option (or Other).'],
  [
    'Description',
    'Personal assistant for reading Telegram chats and saving reply drafts.',
    'Short explanation of how you will use the API.',
  ],
];

export const TelegramAppFormGuide: React.FC<TelegramAppFormGuideProps> = ({
  onSaved,
  disabled = false,
}) => {
  const [error, setError] = useState<string | null>(null);
  const automation = useTelegramCredentialJob(async (job: TelegramInstallJob) => {
    if (job.error || job.phase === 'cancelled') return;
    try {
      const next = await getTelegramSetupStatus();
      onSaved(next);
    } catch (err) {
      setError(toUserErrorMessage(err, 'Failed to refresh setup status'));
    }
  });

  return (
    <div className="me2-telegram-guide">
      <div className="me2-telegram-guide__head">
        <div className="min-w-0">
          <h4 className="me2-telegram-guide__title">
            How to fill Telegram&apos;s “Create new application” form
          </h4>
          <p className="me2-telegram-guide__desc">
            Use these values on{' '}
            <a href="https://my.telegram.org/apps" target="_blank" rel="noreferrer">
              my.telegram.org/apps
            </a>
            , or let Playwright open the page, fill the form, create the app, and save the API ID
            and hash automatically. You only need to sign in to Telegram in the browser window.
          </p>
        </div>
        <button
          type="button"
          className="me2-tools-btn me2-tools-btn--primary me2-tools-btn--sm"
          onClick={() => {
            setError(null);
            void automation.start();
          }}
          disabled={disabled || automation.busy}
        >
          <Globe className="h-3.5 w-3.5" aria-hidden="true" />
          {automation.busy ? 'Browser running…' : 'Use Playwright to fill automatically'}
        </button>
      </div>

      <dl className="me2-telegram-guide__rows">
        {GUIDE_ROWS.map(([field, value, hint]) => (
          <div key={field} className="me2-telegram-guide__row">
            <dt>{field}</dt>
            <dd>
              <code>{value}</code>
              <span>{hint}</span>
            </dd>
          </div>
        ))}
      </dl>
      <p className="me2-telegram-guide__note">
        Click <strong>Create application</strong>, then copy <code>App api_id</code> and{' '}
        <code>App api_hash</code> into the fields below (or let Playwright save them for you).
      </p>

      {automation.job && (
        <TelegramInstallProgress
          job={automation.job}
          onCancel={() => void automation.cancel()}
        />
      )}
      {(error || automation.error) && (
        <p className="me2-telegram-feedback me2-telegram-feedback--error" role="alert">
          {error || automation.error}
        </p>
      )}
    </div>
  );
};
