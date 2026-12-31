import React from "react";
import { AbsoluteFill, Sequence } from "remotion";
import { FontLoader } from "./fonts";
import { AudioMix } from "./AudioMix";
import { SCENES } from "./timeline";
import { HookSplit } from "./scenes/HookSplit";
import { Workspace } from "./scenes/Workspace";
import { AgentCreator } from "./scenes/AgentCreator";
import { Schedule } from "./scenes/Schedule";
import { Artifacts } from "./scenes/Artifacts";
import { GmailWatcher } from "./scenes/GmailWatcher";
import { Scheduler } from "./scenes/Scheduler";
import { BrowserControl } from "./scenes/BrowserControl";
import { ComputerControl } from "./scenes/ComputerControl";
import { Telegram } from "./scenes/Telegram";
import { Voice } from "./scenes/Voice";
import { EndCard } from "./scenes/EndCard";

export const Film: React.FC = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: "#F5F5F7" }}>
      <FontLoader />
      <AudioMix />

      <Sequence from={SCENES.hook.start} durationInFrames={SCENES.hook.dur}>
        <HookSplit />
      </Sequence>
      <Sequence from={SCENES.workspace.start} durationInFrames={SCENES.workspace.dur}>
        <Workspace />
      </Sequence>
      <Sequence from={SCENES.creator.start} durationInFrames={SCENES.creator.dur}>
        <AgentCreator />
      </Sequence>
      <Sequence from={SCENES.schedule.start} durationInFrames={SCENES.schedule.dur}>
        <Schedule />
      </Sequence>
      <Sequence from={SCENES.artifacts.start} durationInFrames={SCENES.artifacts.dur}>
        <Artifacts />
      </Sequence>
      <Sequence from={SCENES.watchers.start} durationInFrames={159}>
        <GmailWatcher />
      </Sequence>
      <Sequence from={SCENES.watchers.start + 159} durationInFrames={156}>
        <Scheduler />
      </Sequence>
      <Sequence from={SCENES.control.start} durationInFrames={174}>
        <BrowserControl />
      </Sequence>
      <Sequence from={SCENES.control.start + 174} durationInFrames={186}>
        <ComputerControl />
      </Sequence>
      <Sequence from={SCENES.telegram.start} durationInFrames={SCENES.telegram.dur}>
        <Telegram />
      </Sequence>
      <Sequence from={SCENES.voice.start} durationInFrames={SCENES.voice.dur}>
        <Voice />
      </Sequence>
      <Sequence from={SCENES.end.start} durationInFrames={SCENES.end.dur}>
        <EndCard />
      </Sequence>
    </AbsoluteFill>
  );
};
