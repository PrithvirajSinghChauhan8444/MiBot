import React from "react";
import { Composition } from "remotion";
import { Film } from "./Film";
import { FastFilm } from "./FastFilm";
import { FPS, HEIGHT, WIDTH } from "./theme";
import { FAST_TOTAL_FRAMES } from "./timeline-fast";

export const RemotionRoot: React.FC = () => (
  <>
    <Composition
      id="Me2Film"
      component={Film}
      durationInFrames={2700}
      fps={FPS}
      width={WIDTH}
      height={HEIGHT}
    />
    <Composition
      id="Me2Fast"
      component={FastFilm}
      durationInFrames={FAST_TOTAL_FRAMES}
      fps={FPS}
      width={WIDTH}
      height={HEIGHT}
    />
  </>
);
