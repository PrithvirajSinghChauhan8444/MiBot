export const SCENES = {
  hook: { start: 0, dur: 270 },
  workspace: { start: 270, dur: 465 },
  creator: { start: 735, dur: 300 },
  schedule: { start: 1035, dur: 210 },
  artifacts: { start: 1245, dur: 180 },
  watchers: { start: 1425, dur: 315 },
  control: { start: 1740, dur: 360 },
  telegram: { start: 2100, dur: 210 },
  voice: { start: 2310, dur: 210 },
  end: { start: 2520, dur: 180 },
} as const;

export const TOTAL_FRAMES = 2700;

// Local click timings (frames) for the captured UI clips
export const WORKSPACE_CLICKS = {
  card: 55,
  reasoning: 158,
  approve: 258,
  confirmed: 285,
};

export const CREATOR_TIMES = {
  customize: 30,
  random: [118, 142, 167, 191, 215, 240],
  lineup: 250,
};

export const SCHEDULE_TIMES = { openMenu: 12, pickWeek: 70, hoverEvent: 198 };
export const ARTIFACT_TIMES = { diagrams: 32, reports: 110, all: 190 };
export const GMAIL_TIMES = { click: 30 };
export const SCHEDULER_TIMES = { click: 30 };
