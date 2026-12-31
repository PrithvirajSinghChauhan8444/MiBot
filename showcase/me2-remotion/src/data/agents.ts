export type AgentShape =
  | "circle"
  | "rectangle"
  | "pill"
  | "wedge"
  | "hex"
  | "pebble"
  | "cloud"
  | "sprout"
  | "droplet"
  | "cat"
  | "star"
  | "twin";

export type AgentEyes = "pill" | "dot" | "wide" | "squint" | "star" | "visor" | "calm";

export interface AgentInfo {
  id: string;
  name: string;
  handle: string;
  color: string;
  shape: AgentShape;
  eyes: AgentEyes;
  role: string;
}

export const AGENTS: AgentInfo[] = [
  { id: "boss", name: "Boss", handle: "@me2", color: "#4169D8", shape: "circle", eyes: "pill", role: "Plans and delegates" },
  { id: "busy", name: "Busy", handle: "@productivity", color: "#2EC4A6", shape: "rectangle", eyes: "squint", role: "Gmail, Calendar, Tasks" },
  { id: "sniff", name: "Sniff", handle: "@research", color: "#6C8CFF", shape: "pill", eyes: "wide", role: "Web research" },
  { id: "tabby", name: "Tabby", handle: "@browser", color: "#FF7E6B", shape: "wedge", eyes: "dot", role: "Browser automation" },
  { id: "gremlin", name: "Gremlin", handle: "@system", color: "#A4D63C", shape: "hex", eyes: "visor", role: "Files and local docs" },
  { id: "brain", name: "Brain", handle: "@memory", color: "#F48FB9", shape: "cloud", eyes: "calm", role: "Memory and rules" },
  { id: "nosy", name: "Nosy", handle: "@curiosity", color: "#6AB7CC", shape: "sprout", eyes: "star", role: "Learns your routines" },
  { id: "hubby", name: "Hubby", handle: "@github", color: "#B8C0CC", shape: "cat", eyes: "dot", role: "Repos and PRs" },
  { id: "clicky", name: "Clicky", handle: "@computer_use", color: "#5BB8FF", shape: "pebble", eyes: "visor", role: "Desktop and phone control" },
  { id: "chatty", name: "Chatty", handle: "@telegram_personal", color: "#2AABEE", shape: "twin", eyes: "pill", role: "Telegram chats" },
  { id: "tweak", name: "Tweak", handle: "@config", color: "#A58BFF", shape: "star", eyes: "calm", role: "Config and safety" },
  { id: "shorty", name: "Shorty", handle: "@summarizer", color: "#D4D4D4", shape: "droplet", eyes: "squint", role: "Summaries" },
];

export const AGENT_BY_ID: Record<string, AgentInfo> = Object.fromEntries(
  AGENTS.map((a) => [a.id, a])
);

export const BOSS = AGENT_BY_ID.boss;
