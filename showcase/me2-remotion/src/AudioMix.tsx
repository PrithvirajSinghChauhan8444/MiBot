import React from "react";
import { Audio, Sequence, staticFile } from "remotion";

type Sfx = {
  f: number;
  src: string;
  vol: number;
  dur: number; // seconds
};

const SFX: Sfx[] = [
  // scene transitions
  { f: 262, src: "sfx/whoosh-1.mp3", vol: 0.55, dur: 1.0 },
  { f: 727, src: "sfx/whoosh-2.mp3", vol: 0.55, dur: 0.9 },
  { f: 1027, src: "sfx/whoosh-3.mp3", vol: 0.5, dur: 1.05 },
  { f: 1237, src: "sfx/whoosh-1.mp3", vol: 0.5, dur: 1.0 },
  { f: 1417, src: "sfx/whoosh-2.mp3", vol: 0.5, dur: 0.9 },
  { f: 1576, src: "sfx/whoosh-soft.wav", vol: 0.6, dur: 0.6 },
  { f: 1732, src: "sfx/whoosh-1.mp3", vol: 0.55, dur: 1.0 },
  { f: 1906, src: "sfx/whoosh-soft.wav", vol: 0.6, dur: 0.6 },
  { f: 2092, src: "sfx/whoosh-3.mp3", vol: 0.5, dur: 1.05 },
  { f: 2302, src: "sfx/whoosh-2.mp3", vol: 0.5, dur: 0.9 },
  { f: 2512, src: "sfx/whoosh-1.mp3", vol: 0.55, dur: 1.0 },

  // hook split
  { f: 40, src: "sfx/riser.wav", vol: 0.45, dur: 1.6 },
  { f: 82, src: "sfx/impact.wav", vol: 0.7, dur: 1.1 },
  { f: 88, src: "sfx/pop.mp3", vol: 0.38, dur: 0.25 },
  { f: 93, src: "sfx/pop.mp3", vol: 0.32, dur: 0.25 },
  { f: 98, src: "sfx/pop.mp3", vol: 0.3, dur: 0.25 },
  { f: 104, src: "sfx/pop.mp3", vol: 0.28, dur: 0.25 },

  // workspace clicks
  { f: 322, src: "sfx/click-1.mp3", vol: 0.95, dur: 0.5 },
  { f: 425, src: "sfx/click-2.mp3", vol: 0.8, dur: 0.3 },
  { f: 525, src: "sfx/click-3.mp3", vol: 0.9, dur: 0.45 },
  { f: 545, src: "sfx/pop.mp3", vol: 0.45, dur: 0.25 },

  // agent creator
  { f: 762, src: "sfx/click-2.mp3", vol: 0.8, dur: 0.3 },
  { f: 853, src: "sfx/pop.mp3", vol: 0.48, dur: 0.25 },
  { f: 877, src: "sfx/pop.mp3", vol: 0.45, dur: 0.25 },
  { f: 902, src: "sfx/pop.mp3", vol: 0.48, dur: 0.25 },
  { f: 926, src: "sfx/pop.mp3", vol: 0.45, dur: 0.25 },
  { f: 950, src: "sfx/pop.mp3", vol: 0.48, dur: 0.25 },
  { f: 975, src: "sfx/pop.mp3", vol: 0.45, dur: 0.25 },
  { f: 942, src: "sfx/riser.wav", vol: 0.36, dur: 1.6 },
  { f: 981, src: "sfx/impact.wav", vol: 0.55, dur: 1.1 },

  // schedule
  { f: 1045, src: "sfx/click-2.mp3", vol: 0.7, dur: 0.3 },
  { f: 1103, src: "sfx/click-1.mp3", vol: 0.85, dur: 0.5 },
  { f: 1140, src: "sfx/pop.mp3", vol: 0.35, dur: 0.25 },
  { f: 1150, src: "sfx/pop.mp3", vol: 0.32, dur: 0.25 },
  { f: 1160, src: "sfx/pop.mp3", vol: 0.3, dur: 0.25 },

  // artifacts
  { f: 1295, src: "sfx/whoosh-soft.wav", vol: 0.4, dur: 0.6 },
  { f: 1302, src: "sfx/pop.mp3", vol: 0.38, dur: 0.25 },
  { f: 1310, src: "sfx/pop.mp3", vol: 0.35, dur: 0.25 },
  { f: 1318, src: "sfx/pop.mp3", vol: 0.35, dur: 0.25 },
  { f: 1326, src: "sfx/pop.mp3", vol: 0.32, dur: 0.25 },

  // watchers
  { f: 1453, src: "sfx/click-2.mp3", vol: 0.75, dur: 0.3 },
  { f: 1510, src: "sfx/pop.mp3", vol: 0.32, dur: 0.25 },
  { f: 1528, src: "sfx/pop.mp3", vol: 0.3, dur: 0.25 },
  { f: 1612, src: "sfx/click-2.mp3", vol: 0.75, dur: 0.3 },
  { f: 1650, src: "sfx/tick.wav", vol: 0.25, dur: 0.1 },
  { f: 1660, src: "sfx/tick.wav", vol: 0.22, dur: 0.1 },
  { f: 1670, src: "sfx/tick.wav", vol: 0.25, dur: 0.1 },
  { f: 1680, src: "sfx/tick.wav", vol: 0.22, dur: 0.1 },

  // browser control
  { f: 1940, src: "sfx/click-2.mp3", vol: 0.65, dur: 0.3 },
  { f: 1972, src: "sfx/click-2.mp3", vol: 0.55, dur: 0.3 },
  { f: 1996, src: "sfx/click-2.mp3", vol: 0.55, dur: 0.3 },
  { f: 2027, src: "sfx/click-1.mp3", vol: 0.85, dur: 0.5 },
  { f: 2052, src: "sfx/click-3.mp3", vol: 0.85, dur: 0.45 },
  { f: 2058, src: "sfx/pop.mp3", vol: 0.4, dur: 0.25 },

  // computer use
  { f: 1956, src: "sfx/click-2.mp3", vol: 0.55, dur: 0.3 },
  { f: 1984, src: "sfx/click-1.mp3", vol: 0.8, dur: 0.5 },
  { f: 2034, src: "sfx/click-3.mp3", vol: 0.65, dur: 0.45 },

  // telegram
  { f: 2116, src: "sfx/pop.mp3", vol: 0.42, dur: 0.25 },
  { f: 2148, src: "sfx/pop.mp3", vol: 0.45, dur: 0.25 },
  { f: 2214, src: "sfx/click-3.mp3", vol: 0.8, dur: 0.45 },
  { f: 2244, src: "sfx/pop.mp3", vol: 0.42, dur: 0.25 },

  // voice
  { f: 2332, src: "sfx/whoosh-soft.wav", vol: 0.38, dur: 0.6 },
  { f: 2420, src: "sfx/pop.mp3", vol: 0.36, dur: 0.25 },

  // end card
  { f: 2484, src: "sfx/riser.wav", vol: 0.42, dur: 1.6 },
  { f: 2518, src: "sfx/impact.wav", vol: 0.7, dur: 1.1 },
];

export const AudioMix: React.FC = () => {
  return (
    <>
      <Audio src={staticFile("music/bed-90.mp3")} volume={0.86} />
      {SFX.map((s, i) => (
        <Sequence key={i} from={s.f} durationInFrames={Math.ceil(s.dur * 30) + 2}>
          <Audio src={staticFile(s.src)} volume={s.vol} />
        </Sequence>
      ))}
    </>
  );
};
