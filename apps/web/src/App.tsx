import React from 'react';
import { AppShell } from './components/layout/AppShell';
import { MascotLab } from './features/mascot-lab/MascotLab';
import { ThemeProvider } from './state/appearance/ThemeContext';
import { WorkspaceProvider } from './state/WorkspaceContext';

export const App: React.FC = () => {
  const isMascotLab = window.location.pathname === '/mascot-lab';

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
