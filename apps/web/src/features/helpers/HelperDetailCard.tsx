import React, { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { HelperAvatar } from '../../components/ui/HelperAvatar';
import { useWorkspace } from '../../state/WorkspaceContext';
import type { SpecialistHelper } from '../../types/agent';

interface HelperDetailCardProps {
  helper: SpecialistHelper;
  configuredModel: string;
  onTryPrompt: (prompt: string) => void;
}

export const HelperDetailCard: React.FC<HelperDetailCardProps> = ({
  helper,
  configuredModel,
  onTryPrompt,
}) => {
  const { config } = useWorkspace();
  const [hovered, setHovered] = useState(false);
  const displayName =
    config.agentAppearance.perHelper[helper.id]?.customName?.trim() ||
    helper.name;

  return (
    <article
      className="me2-tools-panel me2-helper-card"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div className="me2-helper-card__top">
        <div className="me2-helper-card__identity">
          <HelperAvatar
            helperId={helper.id}
            size="md"
            motion={hovered ? 'active' : 'static'}
          />
          <div className="me2-helper-card__copy">
            <h3 className="me2-helper-card__name">{displayName}</h3>
            <span className="me2-helper-card__handle">{helper.handle}</span>
          </div>
        </div>
        <span
          className={`me2-tools-tag me2-tools-tag--${
            helper.enabled ? 'emerald' : 'neutral'
          }`}
        >
          {helper.enabled ? 'Active' : 'Paused'}
        </span>
      </div>

      <p className="me2-helper-card__desc">{helper.description}</p>

      <div className="me2-helper-card__tasks">
        <span className="me2-helper-card__label">One-click tasks</span>
        <div className="me2-helper-card__task-list">
          {helper.sampleTasks.map((task) => (
            <button
              key={task}
              type="button"
              onClick={() => onTryPrompt(task)}
              className="me2-helper-task"
            >
              <span className="me2-helper-task__text">{task}</span>
              <ArrowRight
                className="me2-helper-task__arrow"
                aria-hidden="true"
              />
            </button>
          ))}
        </div>
      </div>

      <div className="me2-helper-card__footer">
        <span>Model</span>
        <span className="me2-helper-card__model">{configuredModel}</span>
      </div>
    </article>
  );
};
