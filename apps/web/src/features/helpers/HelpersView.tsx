import React from 'react';
import { Palette, Settings, Sparkles } from 'lucide-react';
import { useWorkspace } from '../../state/WorkspaceContext';
import '../../styles/workspaceToolsTheme.css';
import './helpersTheme.css';
import { HelperDetailCard } from './HelperDetailCard';

export const HelpersView: React.FC = () => {
  const { helpers, submitPrompt, config, setActiveRoute, setConfigTab } =
    useWorkspace();
  const activeCount = helpers.filter((helper) => helper.enabled).length;

  return (
    <section className="me2-tools-page me2-helpers-page me2-scroll flex h-full min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="me2-tools-page__inner">
        <header className="me2-tools-header me2-animate-stagger">
          <div className="me2-tools-header__lead">
            <span className="me2-tools-mark" aria-hidden="true">
              <Sparkles className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h1 className="me2-tools-title">Specialist Helpers</h1>
              <p className="me2-tools-subtitle">
                Me2 coordinates these focused helpers behind the scenes—or
                launch one directly with a single click.
              </p>
            </div>
          </div>
          <div className="me2-tools-header__actions">
            <span className="me2-tools-chip me2-tools-chip--safe">
              <span className="me2-tools-chip__dot" aria-hidden="true" />
              {activeCount} active
            </span>
            <a
              href="/mascot-lab"
              className="me2-tools-btn me2-tools-btn--secondary"
            >
              <Palette className="h-3.5 w-3.5" aria-hidden="true" />
              Open Mascot Lab
            </a>
            <button
              type="button"
              className="me2-tools-btn me2-tools-btn--secondary"
              onClick={() => {
                setConfigTab('models');
                setActiveRoute('config');
              }}
            >
              <Settings className="h-3.5 w-3.5" aria-hidden="true" />
              Configure models
            </button>
          </div>
        </header>

        <div className="me2-helpers-grid">
          {helpers.map((helper) => (
            <HelperDetailCard
              key={helper.id}
              helper={helper}
              configuredModel={config.helperModels[helper.id] ?? helper.model}
              onTryPrompt={(prompt) => submitPrompt(prompt, helper.id)}
            />
          ))}
        </div>
      </div>
    </section>
  );
};
