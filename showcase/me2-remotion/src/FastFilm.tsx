import React from "react";
import { AbsoluteFill, Sequence } from "remotion";
import { FontLoader } from "./fonts";
import { FAST_SCENES, FAST_TOTAL_FRAMES } from "./timeline-fast";
import { FastHook } from "./scenes/FastHook";
import { FastWorkspace } from "./scenes/FastWorkspace";
import { FastSystem } from "./scenes/FastSystem";
import { FastMore } from "./scenes/FastMore";
import { FastBrowser } from "./scenes/FastBrowser";
import { FastMobile } from "./scenes/FastMobile";
import { FastTelegram } from "./scenes/FastTelegram";
import { EndCard } from "./scenes/EndCard";

export const FastFilm: React.FC = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: "#F5F5F7" }}>
      <FontLoader />
      <Sequence from={FAST_SCENES.hook.start} durationInFrames={FAST_SCENES.hook.dur}>
        <FastHook />
      </Sequence>
      <Sequence from={FAST_SCENES.workspace.start} durationInFrames={FAST_SCENES.workspace.dur}>
        <FastWorkspace />
      </Sequence>
      <Sequence from={FAST_SCENES.system.start} durationInFrames={FAST_SCENES.system.dur}>
        <FastSystem />
      </Sequence>
      <Sequence from={FAST_SCENES.more.start} durationInFrames={FAST_SCENES.more.dur}>
        <FastMore />
      </Sequence>
      <Sequence from={FAST_SCENES.browser.start} durationInFrames={FAST_SCENES.browser.dur}>
        <FastBrowser />
      </Sequence>
      <Sequence from={FAST_SCENES.mobile.start} durationInFrames={FAST_SCENES.mobile.dur}>
        <FastMobile />
      </Sequence>
      <Sequence from={FAST_SCENES.telegram.start} durationInFrames={FAST_SCENES.telegram.dur}>
        <FastTelegram />
      </Sequence>
      <Sequence from={FAST_SCENES.end.start} durationInFrames={FAST_SCENES.end.dur}>
        <EndCard />
      </Sequence>
      <AbsoluteFill style={{ pointerEvents: "none", zIndex: 100, display: "none" }} data-total={FAST_TOTAL_FRAMES} />
    </AbsoluteFill>
  );
};
