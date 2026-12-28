import React from 'react';

interface StarPoint {
  id: string;
  x: number;
  y: number;
  size: number;
  delay: number;
  duration: number;
  kind: 'dot' | 'glint';
  accent?: boolean;
}

const WELCOME_STARS: readonly StarPoint[] = [
  { id: 's1', x: 11, y: 14, size: 1.5, delay: 0.2, duration: 5.8, kind: 'dot' },
  { id: 's2', x: 18, y: 26, size: 8, delay: 1.4, duration: 6.4, kind: 'glint', accent: true },
  { id: 's3', x: 27, y: 12, size: 1.5, delay: 2.9, duration: 5.2, kind: 'dot' },
  { id: 's4', x: 34, y: 22, size: 2, delay: 0.8, duration: 7.1, kind: 'dot', accent: true },
  { id: 's5', x: 43, y: 10, size: 7, delay: 3.6, duration: 6.8, kind: 'glint' },
  { id: 's6', x: 56, y: 13, size: 1.5, delay: 1.9, duration: 5.6, kind: 'dot' },
  { id: 's7', x: 65, y: 21, size: 8, delay: 0.5, duration: 7.4, kind: 'glint', accent: true },
  { id: 's8', x: 74, y: 11, size: 2, delay: 4.1, duration: 6.0, kind: 'dot' },
  { id: 's9', x: 84, y: 19, size: 1.5, delay: 2.3, duration: 5.4, kind: 'dot' },
  { id: 's10', x: 91, y: 28, size: 7, delay: 1.1, duration: 6.9, kind: 'glint' },
  { id: 's11', x: 8, y: 42, size: 2, delay: 3.2, duration: 6.2, kind: 'dot', accent: true },
  { id: 's12', x: 16, y: 58, size: 1.5, delay: 0.9, duration: 5.5, kind: 'dot' },
  { id: 's13', x: 23, y: 46, size: 6, delay: 4.4, duration: 7.6, kind: 'glint' },
  { id: 's14', x: 78, y: 44, size: 7, delay: 2.7, duration: 6.7, kind: 'glint', accent: true },
  { id: 's15', x: 87, y: 54, size: 1.5, delay: 0.4, duration: 5.9, kind: 'dot' },
  { id: 's16', x: 93, y: 41, size: 2, delay: 3.8, duration: 7.2, kind: 'dot' },
  { id: 's17', x: 14, y: 76, size: 7, delay: 2.1, duration: 6.5, kind: 'glint' },
  { id: 's18', x: 25, y: 84, size: 1.5, delay: 1.3, duration: 5.7, kind: 'dot' },
  { id: 's19', x: 38, y: 79, size: 2, delay: 4.6, duration: 6.3, kind: 'dot', accent: true },
  { id: 's20', x: 63, y: 82, size: 1.5, delay: 0.7, duration: 5.3, kind: 'dot' },
  { id: 's21', x: 75, y: 74, size: 8, delay: 3.1, duration: 7.0, kind: 'glint' },
  { id: 's22', x: 85, y: 85, size: 2, delay: 1.8, duration: 6.1, kind: 'dot', accent: true },
  { id: 's23', x: 48, y: 31, size: 6, delay: 2.5, duration: 7.8, kind: 'glint', accent: true },
  { id: 's24', x: 53, y: 69, size: 1.5, delay: 3.9, duration: 6.6, kind: 'dot' },
];

export const WelcomeStarfield: React.FC = () => (
  <div aria-hidden="true" className="me2-welcome-starfield">
    {WELCOME_STARS.map((star) => {
      const style: React.CSSProperties = {
        left: `${star.x}%`,
        top: `${star.y}%`,
        animationDelay: `${star.delay}s`,
        animationDuration: `${star.duration}s`,
      };

      if (star.kind === 'glint') {
        return (
          <svg
            key={star.id}
            viewBox="0 0 16 16"
            width={star.size}
            height={star.size}
            style={style}
            data-accent={star.accent ? 'true' : 'false'}
            className="me2-welcome-star me2-welcome-star--glint"
            fill="currentColor"
          >
            <path d="M8 0 L9.35 6.65 L16 8 L9.35 9.35 L8 16 L6.65 9.35 L0 8 L6.65 6.65 Z" />
          </svg>
        );
      }

      return (
        <span
          key={star.id}
          style={{
            ...style,
            width: `${star.size}px`,
            height: `${star.size}px`,
          }}
          data-accent={star.accent ? 'true' : 'false'}
          className="me2-welcome-star me2-welcome-star--dot"
        />
      );
    })}
  </div>
);
