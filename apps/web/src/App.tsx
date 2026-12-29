import React, { useEffect, useState } from 'react';
import { AppShell } from './components/layout/AppShell';
import { MascotLab } from './features/mascot-lab/MascotLab';
import { resolveAppLocation } from './lib/appRoutes';
import { ThemeProvider } from './state/appearance/ThemeContext';
import { WorkspaceProvider } from './state/WorkspaceContext';

export const App: React.FC = () => {
  const [resolvedLocation, setResolvedLocation] = useState(() =>
    resolveAppLocation(window.location.pathname, window.location.hash)
  );

  useEffect(() => {
    const syncLocation = () => {
      setResolvedLocation(
        resolveAppLocation(window.location.pathname, window.location.hash)
      );
    };
    window.addEventListener('popstate', syncLocation);
    window.addEventListener('hashchange', syncLocation);
    return () => {
      window.removeEventListener('popstate', syncLocation);
      window.removeEventListener('hashchange', syncLocation);
    };
  }, []);

  const isMascotLab = resolvedLocation.location.kind === 'mascot-lab';

  return (
    <ThemeProvider>
      {isMascotLab ? (
        <MascotLab />
      ) : (
        <WorkspaceProvider>
          <AppShell />
        </WorkspaceProvider>
      )}
    </ThemeProvider>
  );
};

export default App;
