import React, { useMemo } from 'react';
import { MascotCharacter } from '../../components/mascot/MascotCharacter';
import { resolveAgentMascotDesign } from '../../components/mascot/mascotPresets';
import { WELCOME_STARTERS, type StarterActionConfig } from '../../data/mockRoutines';
import { resolveUserFirstName } from '../../lib/userName';
import { useWorkspace } from '../../state/WorkspaceContext';
import {
  partitionPerimeterHelpers,
  PerimeterMascotNode,
  type PlacedPerimeterHelper,
} from './AmbientHelperConstellation';
import { StarterCard } from './StarterCard';
import { WelcomeStarfield } from './WelcomeStarfield';

export const WelcomeStage: React.FC = () => {
  const { config, helpers, selectedHelper, setSelectedHelper, submitPrompt } = useWorkspace();

  const firstName = resolveUserFirstName(config.userName);
  const plannerMascot = resolveAgentMascotDesign(config.agentAppearance, 'manager');
  const activeStageDesign = resolveAgentMascotDesign(
    config.agentAppearance,
    selectedHelper === 'auto' ? 'manager' : selectedHelper
  );

  const perimeter = useMemo(() => partitionPerimeterHelpers(helpers), [helpers]);

  const handleSelectStarter = (item: StarterActionConfig) => {
    submitPrompt(item.prompt, item.helper);
  };

  const renderPlacedNode = (placed: PlacedPerimeterHelper) => (
    <PerimeterMascotNode
      key={placed.helper.id}
      placed={placed}
      agentAppearance={config.agentAppearance}
      isSelected={selectedHelper === placed.helper.id}
      onSelectHelper={setSelectedHelper}
    />
  );

  return (
    <div
      style={{ '--stage-accent': activeStageDesign.color } as React.CSSProperties}
      className="me2-scroll relative flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden px-4 py-4 sm:px-8 sm:py-6"
    >
      {/* Atmospheric backdrop: helper-tinted stage spotlight & subtle starry glitter */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
        <div className="me2-welcome-spotlight absolute inset-0" />
        <WelcomeStarfield />
      </div>

      {/* Responsive CSS Grid keeping Boss + hero dead-center while specialists frame all four edges */}
      <div className="relative z-10 mx-auto grid min-h-full w-full max-w-[1680px] grid-cols-1 items-center gap-4 md:grid-cols-[minmax(4.75rem,1fr)_minmax(0,680px)_minmax(4.75rem,1fr)] md:grid-rows-[minmax(5.5rem,1fr)_auto_minmax(5.5rem,1fr)] md:gap-x-5 md:gap-y-3 lg:grid-cols-[minmax(5.5rem,1fr)_minmax(0,840px)_minmax(5.5rem,1fr)] lg:gap-x-6">
        {/* Top perimeter strip */}
        {perimeter.top.length > 0 && (
          <div
            aria-label="Top specialist helpers"
            className="order-1 grid w-full grid-cols-3 items-center gap-3 self-end sm:grid-cols-4 md:col-span-3 md:row-start-1"
          >
            {perimeter.top.map(renderPlacedNode)}
          </div>
        )}

        {/* Left perimeter wing */}
        {perimeter.left.length > 0 && (
          <div
            aria-label="Left specialist helpers"
            className="order-3 flex flex-wrap items-center justify-around gap-4 md:order-none md:col-start-1 md:row-start-2 md:h-full md:flex-col md:justify-evenly md:py-4"
          >
            {perimeter.left.map(renderPlacedNode)}
          </div>
        )}

        {/* Centered classic Home hero & 3-column starter grid (Boss anchored dead-center) */}
        <div className="order-2 mx-auto w-full max-w-[840px] text-center md:order-none md:col-start-2 md:row-start-2">
          <div className="relative mb-2 flex justify-center sm:mb-3">
            <a
              href="/mascot-lab"
              title="Customize mascots in Mascot Lab"
              className="relative block rounded-3xl transition-transform duration-200 hover:scale-[1.03] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--route-accent)]"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -inset-4 rounded-full blur-2xl"
                style={{
                  background: `radial-gradient(circle, color-mix(in srgb, ${plannerMascot.color} 26%, transparent) 0%, transparent 72%)`,
                }}
              />
              <div className="relative h-[clamp(6.25rem,10vw,8.25rem)] w-[clamp(6.25rem,10vw,8.25rem)]">
                <MascotCharacter
                  variant={plannerMascot.shape}
                  color={plannerMascot.color}
                  eyes={plannerMascot.eyes}
                  alt="Me2 planning companion"
                  motionEnabled
                  isActive
                  className="h-full w-full"
                />
              </div>
            </a>
          </div>

          <h1 className="relative z-20 text-2xl font-bold tracking-tight text-ink sm:text-[36px]">
            Welcome, {firstName}!
          </h1>
          <p className="relative z-20 mt-1 text-sm text-ink-secondary sm:mt-1.5 sm:text-[18px]">
            How can Me2 help with your day?
          </p>

          <div className="relative z-20 mt-5 grid grid-cols-1 items-stretch gap-2.5 sm:mt-7 sm:grid-cols-3 sm:gap-3.5">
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

        {/* Right perimeter wing */}
        {perimeter.right.length > 0 && (
          <div
            aria-label="Right specialist helpers"
            className="order-4 flex flex-wrap items-center justify-around gap-4 md:order-none md:col-start-3 md:row-start-2 md:h-full md:flex-col md:justify-evenly md:py-4"
          >
            {perimeter.right.map(renderPlacedNode)}
          </div>
        )}

        {/* Bottom perimeter strip */}
        {perimeter.bottom.length > 0 && (
          <div
            aria-label="Bottom specialist helpers"
            className="order-5 grid w-full grid-cols-2 items-center gap-3 self-start sm:grid-cols-4 md:col-span-3 md:row-start-3"
          >
            {perimeter.bottom.map(renderPlacedNode)}
          </div>
        )}
      </div>
    </div>
  );
};
