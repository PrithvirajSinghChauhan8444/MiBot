import React from 'react';
import { WELCOME_STARTERS, type StarterActionConfig } from '../../data/mockRoutines';
import { useWorkspace } from '../../state/WorkspaceContext';
import { StarterCard } from './StarterCard';
import { MascotCharacter } from '../../components/mascot/MascotCharacter';

export const WelcomeStage: React.FC = () => {
  const { config, submitPrompt } = useWorkspace();
  const firstName = config.userName.trim().split(' ')[0] || 'there';

  const handleSelectStarter = (item: StarterActionConfig) => {
    submitPrompt(item.prompt, item.helper);
  };

  return (
    <div className="me2-scroll flex min-h-0 flex-1 flex-col items-center justify-start overflow-y-auto px-4 py-4 sm:px-8 sm:py-8">
      <div className="my-auto w-full max-w-[860px] text-center">
        <div className="relative mb-1 flex justify-center sm:mb-2">
          <MascotCharacter
            alt="Me2 planning companion"
            motionEnabled
            isActive
            className="relative h-[108px] w-[108px] sm:h-[132px] sm:w-[132px]"
          />
        </div>

        <h1 className="text-2xl font-bold tracking-tight text-[#F5F5F5] sm:text-[36px]">
          Welcome, {firstName}!
        </h1>
        <p className="mt-1 text-sm text-[#C4C4C4] sm:mt-1.5 sm:text-[18px]">
          How can Me2 help with your day?
        </p>

        <div className="mt-5 grid grid-cols-1 items-stretch gap-2.5 sm:mt-8 sm:grid-cols-3 sm:gap-3.5">
 {WELCOME_STARTERS.map((item, idx) => (
            <div
              key={item.id}
              className="me2-animate-stagger"
              style={{ animationDelay: `${idx * 45}ms` }}
            >
              <StarterCard item={item} onSelect={handleSelectStarter} />
            </div>
          ))}
        </div>

      </div>
    </div>
  );
};
