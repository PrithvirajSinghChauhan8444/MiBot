import React from 'react';
import { ThemeGlassSwitcher } from './ThemeGlassSwitcher';

export const ThemeSettingsCard: React.FC = () => {
  return (
    <section className="me2-tools-panel me2-config-theme">
      <div className="me2-config-panel-head">
        <div>
          <h2 className="me2-config-panel-title">Appearance &amp; theme</h2>
          <p className="me2-config-panel-desc">
            Hover the orb to pick Light, System, or Dark.
          </p>
        </div>
      </div>

      <div className="me2-config-theme-stage">
        <ThemeGlassSwitcher />
      </div>
    </section>
  );
};
