import React, { useState } from 'react';
import { ChevronDown, ChevronRight, KeyRound } from 'lucide-react';
import { getAuthToken, setAuthToken } from '../../api/client';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';

export const WebAuthTokenCard: React.FC = () => {
  const [expanded, setExpanded] = useState(false);
  const [tokenInput, setTokenInput] = useState(() => getAuthToken() ?? '');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const hasStoredToken = tokenInput.trim().length > 0;

  const handleSave = () => {
    setAuthToken(tokenInput);
    setSavedNotice(tokenInput.trim() ? 'Token saved to browser storage.' : 'Token cleared.');
  };

  const handleClear = () => {
    setTokenInput('');
    setAuthToken('');
    setSavedNotice('Token cleared.');
  };

  return (
    <Card className="bg-[#181818]" padding="sm">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-3 text-left cursor-pointer"
        aria-expanded={expanded}
      >
        <div className="flex items-center gap-2.5">
          <KeyRound className="h-4 w-4 text-[#A2A2A2]" aria-hidden="true" />
          <div>
            <div className="text-xs font-semibold text-[#F5F5F5]">
              Local Server Access Token (Browser Dev Mode)
            </div>
            <div className="text-xs text-[#A2A2A2]">
              {hasStoredToken ? 'Bearer token configured in browser storage' : 'Not required for local Electron usage'}
            </div>
          </div>
        </div>
        {expanded ? (
          <ChevronDown className="h-4 w-4 text-[#A2A2A2]" aria-hidden="true" />
        ) : (
          <ChevronRight className="h-4 w-4 text-[#A2A2A2]" aria-hidden="true" />
        )}
      </button>

      {expanded && (
        <div className="mt-3 border-t border-[#262626] pt-3">
          <p className="text-xs text-[#C4C4C4]">
            Optional bearer token stored locally in this browser when the backend web server enforces token auth.
          </p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
            <input
              id="cfg-web-auth-token"
              type="password"
              value={tokenInput}
              onChange={(e) => {
                setTokenInput(e.target.value);
                if (savedNotice) setSavedNotice(null);
              }}
              placeholder="Paste web auth token (me2_web_auth_token)"
              className="h-9 flex-1 rounded-xl border border-[#333333] bg-[#161616] px-3 font-mono text-xs text-[#F5F5F5] focus:border-[#555555] focus:bg-[#181818] focus:outline-none"
            />
            <div className="flex items-center gap-2">
              <Button variant="primary" size="sm" onClick={handleSave}>
                Save token
              </Button>
              {tokenInput && (
                <Button variant="secondary" size="sm" onClick={handleClear}>
                  Clear
                </Button>
              )}
            </div>
          </div>
          {savedNotice && <p className="mt-2 text-xs text-[#7FD1AE]">{savedNotice}</p>}
        </div>
      )}
    </Card>
  );
};
