import React from 'react';
import { Check, MessageCircleQuestion } from 'lucide-react';
import { MascotCharacter } from '../../components/mascot/MascotCharacter';
import type { CuriosityQuestion } from '../../types/memory';

interface MemoryCuriosityPanelProps {
  questions: CuriosityQuestion[];
  onAnswer: (id: string, value: string) => void;
}

export const MemoryCuriosityPanel: React.FC<MemoryCuriosityPanelProps> = ({
  questions,
  onAnswer,
}) => {
  if (questions.length === 0) {
    return (
      <div className="me2-tools-empty">
        <span className="me2-tools-empty__icon" aria-hidden="true">
          <MessageCircleQuestion className="h-4 w-4" />
        </span>
        <p className="me2-tools-empty__title">No open questions</p>
        <p className="me2-tools-empty__desc">
          Me2 will ask a quick question here when a preference would help.
        </p>
      </div>
    );
  }

  return (
    <div className="me2-memory-curiosity">
      {questions.map((item) => (
        <article key={item.id} className="me2-tools-panel me2-curiosity-card">
          <div className="me2-curiosity-card__body">
            <span className="me2-curiosity-card__mascot" aria-hidden="true">
              <MascotCharacter
                variant="circle"
                color="#83B51A"
                className="h-6 w-6"
              />
            </span>
            <div className="me2-curiosity-card__content">
              <div className="me2-curiosity-card__head">
                <h2 className="me2-curiosity-card__question">
                  {item.question}
                </h2>
                {item.answeredValue && (
                  <span className="me2-tools-tag me2-tools-tag--emerald">
                    <Check className="h-3 w-3" aria-hidden="true" />
                    Saved: {item.answeredValue}
                  </span>
                )}
              </div>
              <p className="me2-curiosity-card__context">{item.context}</p>
              <div className="me2-curiosity-card__options">
                {item.suggestions.map((option) => (
                  <button
                    key={option}
                    type="button"
                    data-active={item.answeredValue === option}
                    aria-pressed={item.answeredValue === option}
                    onClick={() => onAnswer(item.id, option)}
                    className="me2-curiosity-option"
                  >
                    {item.answeredValue === option && (
                      <Check className="h-3 w-3" aria-hidden="true" />
                    )}
                    {option}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </article>
      ))}
    </div>
  );
};
