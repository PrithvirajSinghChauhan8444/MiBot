export type HelperId =
  | 'auto'
  | 'productivity'
  | 'research'
  | 'browser'
  | 'system'
  | 'memory'
  | 'curiosity'
  | 'github'
  | 'computer_use'
  | 'telegram_personal'
  | 'config'
  | 'summarizer';

export type AvatarPackId =
  | 'me2_mascots'
  | 'chibi_doodles'
  | 'spirit_totems'
  | 'desk_bots'
  | 'frosted_icons';
export type AvatarMotionState = 'static' | 'idle' | 'active' | 'alert';
export type AvatarFrameShape = 'circle' | 'squircle' | 'cutout';
export type AvatarTintId =
  | 'default'
  | 'iris'
  | 'sky'
  | 'mint'
  | 'amber'
  | 'violet'
  | 'rose'
  | 'obsidian';

export type MascotBodyShape =
  | 'circle'
  | 'rectangle'
  | 'pill'
  | 'wedge'
  | 'hex'
  | 'pebble'
  | 'cloud'
  | 'sprout'
  | 'droplet'
  | 'cat'
  | 'star'
  | 'twin';

export type MascotEyeStyle =
  | 'pill'
  | 'dot'
  | 'wide'
  | 'squint'
  | 'star'
  | 'visor'
  | 'calm';

export interface MascotDesign {
  id: string;
  name: string;
  descriptor?: string;
  shape: MascotBodyShape;
  color: string;
  eyes: MascotEyeStyle;
  isPreset?: boolean;
}

export interface HelperVisualConfig {
  pack?: AvatarPackId;
  tint?: AvatarTintId;
  shape?: AvatarFrameShape;
  customName?: string;
  customImageUrl?: string;
}

export interface AgentAppearanceSettings {
  globalPack: AvatarPackId;
  globalShape: AvatarFrameShape;
  showSeatedCompanion: boolean;
  followActiveHelper: boolean;
  perHelper: Partial<Record<HelperId, HelperVisualConfig>>;
  mascotDesigns: MascotDesign[];
  agentAssignments: Record<string, string>;
}

export interface SpecialistHelper {
  id: HelperId;
  handle: string;
  name: string;
  shortLabel: string;
  tagline: string;
  description: string;
  accentBg: string;
  accentText: string;
  accentDot: string;
  enabled: boolean;
  model: string;
  sampleTasks: string[];
}
