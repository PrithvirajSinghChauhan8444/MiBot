import React, { useState } from 'react';
import { ChevronDown, KeyRound } from 'lucide-react';
import { getAuthToken, setAuthToken } from '../../api/client';

export const WebAuthTokenCard: React.FC = () => {
  const [expanded, setExpanded] = useState(false);
  const [tokenInput, setTokenInput] = useState(() => getAuthToken() ?? '');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const hasStoredToken = tokenInput.trim().length > 0;

  const handleSave = () => {
    setAuthToken(tokenInput);
    setSavedNotice(
      tokenInput.trim()
        ? 'Token saved to browser storage.'
        : 'Token cleared.'
    );
  };

  const handleClear = () => {
    setTokenInput('');
    setAuthToken('');
    setSavedNotice('Token cleared.');
  };

  return (
    <section
      className="me2-tools-panel me2-config-token"
      data-expanded={expanded}
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="me2-config-token__toggle"
        aria-expanded={expanded}
      >
        <span className="me2-config-row__lead">
          <span className="me2-config-icon-tile" aria-hidden="true">
            <KeyRound className="h-4 w-4" />
          </span>
          <span className="me2-config-token__copy">
            <span className="me2-config-row__title">
              Local server access token
            </span>
            <span className="me2-config-row__desc">
              {hasStoredToken
                ? 'Bearer token configured in browser storage'
                : 'Not required for local desktop usage'}
            </span>
          </span>
        </span>
        <span className="me2-config-token__meta">
          <span
            className={`me2-tools-tag ${
              hasStoredToken
                ? 'me2-tools-tag--emerald'
                : 'me2-tools-tag--neutral'
            }`}
          >
            {hasStoredToken ? 'Configured' : 'Not set'}
          </span>
          <ChevronDown
            className={`me2-config-token__chevron ${
              expanded ? 'is-open' : ''
            }`}
            aria-hidden="true"
          />
        </span>
      </button>

      {expanded && (
        <div className="me2-config-token__body">
          <p className="me2-config-row__desc">
            Optional bearer token stored locally in this browser when the
            backend web server enforces token auth.
          </p>
          <div className="me2-config-token__form">
            <input
              id="cfg-web-auth-token"
              type="password"
              value={tokenInput}
              onChange={(e) => {
                setTokenInput(e.target.value);
                if (savedNotice) setSavedNotice(null);
              }}
              placeholder="Paste web auth token (me2_web_auth_token)"
              aria-label="Local server access token"
              className="me2-tools-input me2-mono"
            />
            <div className="me2-config-token__actions">
              <button
                type="button"
                className="me2-tools-btn me2-tools-btn--primary me2-tools-btn--sm"
                onClick={handleSave}
              >
                Save token
              </button>
              {tokenInput && (
                <button
                  type="button"
                  className="me2-tools-btn me2-tools-btn--secondary me2-tools-btn--sm"
                  onClick={handleClear}
                >
                  Clear
                </button>
              )}
            </div>
          </div>
          {savedNotice && (
            <p className="me2-config-saved" style={{ marginTop: 8 }}>
              {savedNotice}
            </p>
          )}
        </div>
      )}
    </section>
  );
};
