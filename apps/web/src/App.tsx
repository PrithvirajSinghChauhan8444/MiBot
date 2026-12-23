import React from 'react';
import { AppShell } from './components/layout/AppShell';
import { MascotLab } from './features/mascot-lab/MascotLab';
import { WorkspaceProvider } from './state/WorkspaceContext';

export const App: React.FC = () => {
  if (window.location.pathname === '/mascot-lab') {
    return <MascotLab />;
  }

  return (
    <WorkspaceProvider>
      <AppShell />
    </WorkspaceProvider>
  );
};

export default App;
