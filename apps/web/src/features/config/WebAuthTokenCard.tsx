import React, { useState } from 'react';
import { getAuthToken, setAuthToken } from '../../api/client';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';

export const WebAuthTokenCard: React.FC = () => {
  const [tokenInput, setTokenInput] = useState(() => getAuthToken() ?? '');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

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
    <Card className="bg-white">
      <h2 className="text-sm font-semibold text-[#12151C]">
        Web Access Token
      </h2>
      <p className="mt-1 text-xs text-[#545B68]">
        Optional bearer token stored locally in this browser when the backend web server requires authentication.
      </p>

      <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <input
          id="cfg-web-auth-token"
          type="password"
          value={tokenInput}
          onChange={(e) => {
            setTokenInput(e.target.value);
            if (savedNotice) setSavedNotice(null);
          }}
          placeholder="Paste web auth token (me2_web_auth_token)"
          className="h-9 flex-1 rounded-xl border border-[#E5E8EE] bg-[#F8F9FB] px-3 font-mono text-xs text-[#12151C] focus:border-[#B9C1D0] focus:bg-white focus:outline-none"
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

      {savedNotice && (
        <p className="mt-2 text-xs text-[#2F5E44]">{savedNotice}</p>
      )}
    </Card>
  );
};
