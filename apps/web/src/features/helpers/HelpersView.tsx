import React from 'react';
import { Settings } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { useWorkspace } from '../../state/WorkspaceContext';
import { HelperDetailCard } from './HelperDetailCard';

export const HelpersView: React.FC = () => {
  const { helpers, submitPrompt, config, setActiveRoute, setConfigTab } = useWorkspace();

  return (
    <section className="me2-scroll flex-1 overflow-y-auto bg-[#161616] px-3 py-3 sm:px-4 lg:px-4 lg:py-4">
      <div className="mx-auto max-w-4xl">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-[#F5F5F5]">
              Specialist Helpers
            </h1>
            <p className="mt-1 text-sm text-[#C4C4C4]">
              Me2 coordinates these focused helpers behind the scenes—or you can launch one directly in a click.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setConfigTab('models');
                setActiveRoute('config');
              }}
            >
              <Settings className="h-3.5 w-3.5" aria-hidden="true" />
              Configure models
            </Button>
          </div>
        </header>

        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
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
