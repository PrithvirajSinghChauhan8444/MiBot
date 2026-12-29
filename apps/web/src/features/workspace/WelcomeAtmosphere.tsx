import React from 'react';

/**
 * Ambient welcome-stage backdrop: a warm solar aura, faint concentric orbits,
 * and an ordered dot field that frames the workspace without competing with copy.
 */
export const WelcomeAtmosphere: React.FC = () => (
  <div className="me2-welcome-atmosphere" aria-hidden="true">
    <span className="me2-welcome-grid" />
    <span className="me2-welcome-aura" />
    <span className="me2-welcome-orbit me2-welcome-orbit--inner" />
    <span className="me2-welcome-orbit me2-welcome-orbit--mid" />
    <span className="me2-welcome-orbit me2-welcome-orbit--outer" />
    <span className="me2-welcome-spark me2-welcome-spark--a" />
    <span className="me2-welcome-spark me2-welcome-spark--b" />
  </div>
);
