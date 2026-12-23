import React, { useEffect, useState } from 'react';
import './mascot-lab.css';

type Prototype = {
  id: string;
  name: string;
  descriptor: string;
  color: string;
  shape: 'circle' | 'rectangle' | 'pill' | 'wedge' | 'hex';
  detail: string;
};

const prototypes: Prototype[] = [
  { id: '01', name: 'Dot', descriptor: 'Lopsided round blob', color: '#D98218', shape: 'circle', detail: 'An almost-round shape with a slightly wonky outline and a simple face.' },
  { id: '02', name: 'Ping', descriptor: 'Soft, uneven square', color: '#009E88', shape: 'rectangle', detail: 'A loose square shape with subtly uneven sides and corners.' },
  { id: '03', name: 'Band', descriptor: 'Tall bean shape', color: '#4169D8', shape: 'pill', detail: 'A tall, asymmetrical bean shape, wider at one shoulder.' },
  { id: '04', name: 'Spark', descriptor: 'Wonky rounded triangle', color: '#D95442', shape: 'wedge', detail: 'A soft triangular blob with imperfect curves instead of precise corners.' },
  { id: '05', name: 'Loop', descriptor: 'Loose cloud shape', color: '#83B51A', shape: 'hex', detail: 'An irregular, playful outline built from a few simple curves.' },
];

type BotMotion = {
  eyesX: number;
  eyesY: number;
  limbsX: number;
  limbsY: number;
  limbsRotation: number;
  leftHandX: number;
  leftHandY: number;
  leftHandRotation: number;
  rightHandX: number;
  rightHandY: number;
  rightHandRotation: number;
  leftFootY: number;
  rightFootY: number;
  bodyY: number;
  bodyScaleX: number;
  bodyScaleY: number;
};

const stillPose: BotMotion = {
  eyesX: 0, eyesY: 0, limbsX: 0, limbsY: 0, limbsRotation: 0,
  leftHandX: 0, leftHandY: 0, leftHandRotation: 0, rightHandX: 0,
  rightHandY: 0, rightHandRotation: 0, leftFootY: 0, rightFootY: 0,
  bodyY: 0, bodyScaleX: 1, bodyScaleY: 1,
};

function randomBetween(min: number, max: number) {
  return min + Math.random() * (max - min);
}

function BotDrawing({ shape, color, isActive, motionEnabled }: {
  shape: Prototype['shape'];
  color: string;
  isActive: boolean;
  motionEnabled: boolean;
}) {
  const [pose, setPose] = useState(stillPose);

  useEffect(() => {
    if (!motionEnabled) {
      setPose(stillPose);
      return;
    }

    let timeoutId: number;
    const chooseNextPose = () => {
      setPose({
        eyesX: randomBetween(-9, 9),
        eyesY: randomBetween(-7, 7),
        limbsX: randomBetween(-2, 2),
        limbsY: randomBetween(-3, 2),
        limbsRotation: randomBetween(-3, 3),
        leftHandX: randomBetween(-3, 3),
        leftHandY: randomBetween(-4, 3),
        leftHandRotation: randomBetween(-18, 18),
        rightHandX: randomBetween(-3, 3),
        rightHandY: randomBetween(-4, 3),
        rightHandRotation: randomBetween(-18, 18),
        leftFootY: randomBetween(-3, 3),
        rightFootY: randomBetween(-3, 3),
        bodyY: isActive ? randomBetween(-11, 1) : 0,
        bodyScaleX: isActive ? randomBetween(.97, 1.04) : 1,
        bodyScaleY: isActive ? randomBetween(.96, 1.04) : 1,
      });
      timeoutId = window.setTimeout(chooseNextPose, randomBetween(550, 1250));
    };

    timeoutId = window.setTimeout(chooseNextPose, randomBetween(250, 900));
    return () => window.clearTimeout(timeoutId);
  }, [isActive, motionEnabled]);

  const handPose = (x: number, y: number, rotation: number) => ({
    transform: `translate(${x}px, ${y}px) rotate(${rotation}deg)`,
  });

  const bodies: Record<Prototype['shape'], React.ReactNode> = {
    circle: <path className="bot-shell" d="M81 27c17 0 34 8 42 24 9 17 5 42-4 56-10 14-31 19-49 15-18-4-34-16-38-34-4-17 1-37 14-49 9-9 22-13 35-12Z" />,
    rectangle: <path className="bot-shell" d="M61 31c15-3 35 2 49 11 11 7 14 18 13 34-1 19 0 35-13 43-12 8-34 5-50 3-17-2-26-11-27-28-1-18 2-40 8-51 4-7 11-10 20-12Z" />,
    pill: <path className="bot-shell" d="M80 25c18-1 31 8 37 24 5 12 3 27 4 42 1 18-7 31-22 35-15 5-36 1-48-9-12-10-11-25-10-42 1-15 1-30 10-40 7-7 17-10 29-10Z" />,
    wedge: <path className="bot-shell" d="M80 28c7 0 12 6 17 13l31 42c7 10 5 21-3 29-10 10-26 10-43 10-18 0-37 1-47-10-8-9-7-19 0-29l29-41c5-8 10-14 16-14Z" />,
    hex: <path className="bot-shell" d="M52 45c8-12 20-13 30-9 10-9 26-5 32 5 15-2 23 7 21 20 10 9 7 23-2 30 3 15-9 25-22 24-9 12-23 12-33 4-14 7-29 1-32-12-14-2-21-14-15-27-9-12-3-27 9-35-1-8 4-15 12-17Z" />,
  };

  return (
    <svg className="prototype-bot" viewBox="0 0 160 160" role="img" aria-label={`${shape} assistant bot prototype`}>
      <ellipse className="bot-shadow" cx="80" cy="145" rx="35" ry="5" />
      <g className="bot-limbs" style={{
        color,
        transform: `translate(${pose.limbsX}px, ${pose.limbsY}px) rotate(${pose.limbsRotation}deg)`,
      }}>
        <rect className="bot-hand" x="22" y="86" width="11" height="14" rx="5.5" style={handPose(pose.leftHandX, pose.leftHandY, pose.leftHandRotation)} />
        <rect className="bot-hand" x="127" y="86" width="11" height="14" rx="5.5" style={handPose(pose.rightHandX, pose.rightHandY, pose.rightHandRotation)} />
        <ellipse className="bot-foot" cx="63" cy="135" rx="10" ry="5" style={{ transform: `translateY(${pose.leftFootY}px)` }} />
        <ellipse className="bot-foot" cx="97" cy="135" rx="10" ry="5" style={{ transform: `translateY(${pose.rightFootY}px)` }} />
      </g>
      <g className="bot-body" style={{
        color,
        transform: `translateY(${pose.bodyY}px) scale(${pose.bodyScaleX}, ${pose.bodyScaleY})`,
      }}>
        {bodies[shape]}
        <g className="bot-eyes" style={{ transform: `translate(${pose.eyesX}px, ${pose.eyesY}px)` }}>
          <rect className="bot-eye" x="58" y="63" width="10" height="21" rx="5" />
          <rect className="bot-eye" x="92" y="63" width="10" height="21" rx="5" />
        </g>
        <path className="bot-smile" d="M73 96c4 5 10 5 14 0" />
      </g>
    </svg>
  );
}

export function MascotLab() {
  const [active, setActive] = useState('01');
  const [motion, setMotion] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);
  const motionAllowed = motion && !reducedMotion;
  const selected = prototypes.find((prototype) => prototype.id === active) ?? prototypes[0];

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updatePreference = () => setReducedMotion(preference.matches);
    updatePreference();
    preference.addEventListener('change', updatePreference);
    return () => preference.removeEventListener('change', updatePreference);
  }, []);

  return (
    <main className={`mascot-lab ${motionAllowed ? '' : 'is-still'}`} style={{ '--active-color': selected.color } as React.CSSProperties}>
      <header className="lab-header">
        <a className="lab-wordmark" href="/" aria-label="Return to assistant">me<span>2</span></a>
        <span className="lab-status"><i /> Concept playground</span>
        <button className="motion-toggle" onClick={() => setMotion((value) => !value)} aria-pressed={motionAllowed}>
          <span className="toggle-dot" /> Motion {motionAllowed ? 'on' : 'off'}
        </button>
      </header>

      <section className="lab-intro">
        <div>
          <p className="lab-overline">Mascot direction / first pass</p>
          <h1>Five little forms.<br /><span>One shared spirit.</span></h1>
        </div>
        <p className="lab-intro-copy">A slow wandering gaze, independently scrambling limbs, and a soft squash-bounce give the bots their own motion signature.</p>
      </section>

      <section className="prototype-grid" aria-label="Five mascot prototypes">
 {prototypes.map((prototype) => (
          <button
            key={prototype.id}
            className={`prototype-card ${active === prototype.id ? 'is-selected' : ''}`}
            style={{ '--bot-color': prototype.color } as React.CSSProperties}
            onClick={() => setActive(prototype.id)}
            aria-pressed={active === prototype.id}
          >
            <span className="prototype-index">{prototype.id}</span>
          <span className={`bot-stage shape-${prototype.shape}`}><BotDrawing
            shape={prototype.shape}
            color={prototype.color}
            isActive={active === prototype.id}
            motionEnabled={motionAllowed}
          /></span>
            <span className="prototype-info"><strong>{prototype.name}</strong><small>{prototype.descriptor}</small></span>
            <span className="select-mark" aria-hidden="true">↗</span>
          </button>
        ))}
      </section>

      <section className="lab-detail" aria-live="polite">
        <div className="detail-title">
          <span className="detail-swatch" />
          <div><span>Selected base</span><h2>{selected.name}</h2></div>
        </div>
        <p>{selected.detail} Every option can use the same blink, hover, and soft squash animation.</p>
        <div className="motion-notes" aria-label="Animation principles">
          <span><b>01</b> Gaze</span><span><b>02</b> Limb scramble</span><span><b>03</b> Bounce</span>
        </div>
      </section>
      <footer className="lab-footer"><span>ME2 / CHARACTER STUDY</span><span>Simple shapes. Big personalities.</span></footer>
    </main>
  );
}
