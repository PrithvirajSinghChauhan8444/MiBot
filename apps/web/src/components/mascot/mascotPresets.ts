import type {
  AgentAppearanceSettings,
  HelperId,
  MascotBodyShape,
  MascotDesign,
  MascotEyeStyle,
} from '../../types/agent';

export interface AgentLookPreset {
  shape: MascotBodyShape;
  color: string;
  eyes: MascotEyeStyle;
}

export const DEFAULT_AGENT_MASCOT_LOOKS: Record<HelperId, AgentLookPreset> = {
  auto: { shape: 'circle', color: '#F0A23C', eyes: 'pill' },
  productivity: { shape: 'rectangle', color: '#2EC4A6', eyes: 'squint' },
  research: { shape: 'pill', color: '#6C8CFF', eyes: 'wide' },
  browser: { shape: 'wedge', color: '#FF7E6B', eyes: 'dot' },
  system: { shape: 'hex', color: '#A4D63C', eyes: 'visor' },
  memory: { shape: 'cloud', color: '#F48FB9', eyes: 'calm' },
  curiosity: { shape: 'sprout', color: '#6AB7CC', eyes: 'star' },
  github: { shape: 'cat', color: '#B8C0CC', eyes: 'dot' },
  computer_use: { shape: 'pebble', color: '#5BB8FF', eyes: 'visor' },
  telegram_personal: { shape: 'twin', color: '#2AABEE', eyes: 'pill' },
  config: { shape: 'star', color: '#A58BFF', eyes: 'calm' },
  summarizer: { shape: 'droplet', color: '#D4D4D4', eyes: 'squint' },
};

export const MASCOT_VARIANTS: Record<HelperId, MascotBodyShape> = {
  auto: DEFAULT_AGENT_MASCOT_LOOKS.auto.shape,
  productivity: DEFAULT_AGENT_MASCOT_LOOKS.productivity.shape,
  research: DEFAULT_AGENT_MASCOT_LOOKS.research.shape,
  browser: DEFAULT_AGENT_MASCOT_LOOKS.browser.shape,
  system: DEFAULT_AGENT_MASCOT_LOOKS.system.shape,
  memory: DEFAULT_AGENT_MASCOT_LOOKS.memory.shape,
  curiosity: DEFAULT_AGENT_MASCOT_LOOKS.curiosity.shape,
  github: DEFAULT_AGENT_MASCOT_LOOKS.github.shape,
  computer_use: DEFAULT_AGENT_MASCOT_LOOKS.computer_use.shape,
  telegram_personal: DEFAULT_AGENT_MASCOT_LOOKS.telegram_personal.shape,
  config: DEFAULT_AGENT_MASCOT_LOOKS.config.shape,
  summarizer: DEFAULT_AGENT_MASCOT_LOOKS.summarizer.shape,
};

export const MASCOT_COLORS: Record<MascotBodyShape, string> = {
  circle: '#F0A23C',
  rectangle: '#2EC4A6',
  pill: '#6C8CFF',
  wedge: '#FF7E6B',
  hex: '#A4D63C',
  pebble: '#5BB8FF',
  cloud: '#F48FB9',
  sprout: '#6AB7CC',
  droplet: '#D4D4D4',
  cat: '#B8C0CC',
  star: '#A58BFF',
  twin: '#E87BA9',
};

export const STARTER_MASCOT_PRESETS: MascotDesign[] = [
  {
    id: 'preset-dot',
    name: 'Dot',
    descriptor: 'Lopsided round blob',
    shape: 'circle',
    color: '#D98218',
    eyes: 'pill',
    isPreset: true,
  },
  {
    id: 'preset-ping',
    name: 'Ping',
    descriptor: 'Soft, uneven square',
    shape: 'rectangle',
    color: '#009E88',
    eyes: 'pill',
    isPreset: true,
  },
  {
    id: 'preset-band',
    name: 'Band',
    descriptor: 'Tall bean shape',
    shape: 'pill',
    color: '#4169D8',
    eyes: 'pill',
    isPreset: true,
  },
  {
    id: 'preset-spark',
    name: 'Spark',
    descriptor: 'Wonky rounded triangle',
    shape: 'wedge',
    color: '#D95442',
    eyes: 'pill',
    isPreset: true,
  },
  {
    id: 'preset-loop',
    name: 'Loop',
    descriptor: 'Loose cloud shape',
    shape: 'hex',
    color: '#83B51A',
    eyes: 'pill',
    isPreset: true,
  },
];

export const MASCOT_SHAPE_OPTIONS: {
  id: MascotBodyShape;
  label: string;
  descriptor: string;
}[] = [
  { id: 'circle', label: 'Dot', descriptor: 'Lopsided round blob' },
  { id: 'rectangle', label: 'Ping', descriptor: 'Soft uneven square' },
  { id: 'pill', label: 'Band', descriptor: 'Tall asymmetric bean' },
  { id: 'wedge', label: 'Spark', descriptor: 'Wonky rounded triangle' },
  { id: 'hex', label: 'Loop', descriptor: 'Loose scalloped cloud' },
  { id: 'pebble', label: 'Pebble', descriptor: 'Wide cozy river stone' },
  { id: 'cloud', label: 'Nimbus', descriptor: 'Fluffy tufted puff' },
  { id: 'sprout', label: 'Sprout', descriptor: 'Organic bulb with leaf tuft' },
  { id: 'droplet', label: 'Dew', descriptor: 'Soft teardrop silhouette' },
  { id: 'cat', label: 'Whisk', descriptor: 'Blob with twin ear nubs' },
  { id: 'star', label: 'Burst', descriptor: 'Five-lobe star cushion' },
  { id: 'twin', label: 'Mochi', descriptor: 'Stacked double-squish form' },
];

export const MASCOT_EYE_OPTIONS: {
  id: MascotEyeStyle;
  label: string;
  descriptor: string;
}[] = [
  { id: 'pill', label: 'Classic Pill', descriptor: 'Signature tall ovals' },
  { id: 'dot', label: 'Button Dot', descriptor: 'Crisp round dots' },
  { id: 'wide', label: 'Curious Wide', descriptor: 'Expressive wide eyes' },
  { id: 'squint', label: 'Happy Arc', descriptor: 'Cheerful curved arches' },
  { id: 'star', label: 'Sparkle', descriptor: 'Four-point star gleams' },
  { id: 'visor', label: 'Robo Visor', descriptor: 'Sleek pill-shaped visor' },
  { id: 'calm', label: 'Chill Half', descriptor: 'Relaxed half-lidded look' },
];

export const MASCOT_COLOR_SWATCHES: string[] = [
  '#D98218',
  '#009E88',
  '#4169D8',
  '#D95442',
  '#83B51A',
  '#9B86FF',
  '#E87BA9',
  '#6AB7CC',
  '#F0B860',
  '#B8C0CC',
];

const RANDOM_COLOR_POOL: string[] = [
  ...MASCOT_COLOR_SWATCHES,
  '#F29E4C',
  '#2EC4A6',
  '#5B8DEF',
  '#E76F51',
  '#A4D63C',
  '#C77DFF',
];

const RANDOM_NAME_PREFIXES = [
  'Sunny',
  'Mint',
  'Cobalt',
  'Coral',
  'Moss',
  'Nova',
  'Pebble',
  'Breeze',
  'Spark',
  'Cloud',
];

export function pickRandomMascotTraits(current?: {
  shape?: MascotBodyShape;
  color?: string;
  eyes?: MascotEyeStyle;
}): {
  shape: MascotBodyShape;
  color: string;
  eyes: MascotEyeStyle;
  suggestedName: string;
} {
  const shapePool = MASCOT_SHAPE_OPTIONS.filter((o) => o.id !== current?.shape);
  const nextShape = (shapePool.length > 0 ? shapePool : MASCOT_SHAPE_OPTIONS)[
    Math.floor(Math.random() * (shapePool.length > 0 ? shapePool.length : MASCOT_SHAPE_OPTIONS.length))
  ];

  const curColor = current?.color?.toUpperCase();
  const colorPool = RANDOM_COLOR_POOL.filter((c) => c.toUpperCase() !== curColor);
  const nextColor = (colorPool.length > 0 ? colorPool : RANDOM_COLOR_POOL)[
    Math.floor(Math.random() * (colorPool.length > 0 ? colorPool.length : RANDOM_COLOR_POOL.length))
  ];

  const eyePool = MASCOT_EYE_OPTIONS.filter((o) => o.id !== current?.eyes);
  const nextEye = (eyePool.length > 0 ? eyePool : MASCOT_EYE_OPTIONS)[
    Math.floor(Math.random() * (eyePool.length > 0 ? eyePool.length : MASCOT_EYE_OPTIONS.length))
  ];

  const prefix = RANDOM_NAME_PREFIXES[Math.floor(Math.random() * RANDOM_NAME_PREFIXES.length)];
  return {
    shape: nextShape.id,
    color: nextColor,
    eyes: nextEye.id,
    suggestedName: `${prefix} ${nextShape.label}`,
  };
}

export function toBackendAgentId(agentOrHelperId: string): string {
  const clean = agentOrHelperId.trim().toLowerCase();
  return clean === 'auto' ? 'manager' : clean;
}

export function findKnownFrontendHelperId(agentId: string): HelperId | undefined {
  const clean = agentId.trim().toLowerCase();
  if (clean === 'manager' || clean === 'orchestrator' || clean === 'auto' || clean === '') {
    return 'auto';
  }
  if (clean in MASCOT_VARIANTS) {
    return clean as HelperId;
  }
  return undefined;
}

export function toFrontendHelperId(agentId: string): HelperId {
  return findKnownFrontendHelperId(agentId) ?? 'auto';
}

export function findMatchingStarterPreset(
  shape: MascotBodyShape,
  color: string,
  eyes: MascotEyeStyle
): MascotDesign | undefined {
  const cleanColor = color.trim().toUpperCase();
  return STARTER_MASCOT_PRESETS.find(
    (p) =>
      p.shape === shape &&
      p.color.toUpperCase() === cleanColor &&
      p.eyes === eyes
  );
}

export function buildAgentCustomDesignId(agentId: string): string {
  const clean = agentId
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `agent-${clean || 'custom'}`;
}

export function findMascotDesignById(
  designs: MascotDesign[],
  designId?: string
): MascotDesign | undefined {
  if (!designId) return undefined;
  const target = designId.trim().toLowerCase();
  if (!target) return undefined;
  return (
    designs.find((d) => d.id.toLowerCase() === target) ??
    STARTER_MASCOT_PRESETS.find((d) => d.id.toLowerCase() === target)
  );
}

export interface ResolvedMascotVisual {
  shape: MascotBodyShape;
  color: string;
  eyes: MascotEyeStyle;
  assignedDesign?: MascotDesign;
}

function hashAgentId(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return hash;
}

/**
 * Returns the unique default look (shape, color, eyes) for a known or custom agent ID.
 */
export function resolveDefaultAgentLook(
  agentOrHelperId: string,
  defaultColor?: string
): AgentLookPreset {
  const knownFrontendId = findKnownFrontendHelperId(agentOrHelperId);
  if (knownFrontendId) {
    const preset = DEFAULT_AGENT_MASCOT_LOOKS[knownFrontendId];
    return {
      shape: preset.shape,
      color: defaultColor ?? preset.color,
      eyes: preset.eyes,
    };
  }

  const hash = hashAgentId(agentOrHelperId.trim().toLowerCase() || 'agent');
  const shape = MASCOT_SHAPE_OPTIONS[hash % MASCOT_SHAPE_OPTIONS.length].id;
  const color =
    defaultColor ??
    MASCOT_COLOR_SWATCHES[(hash >>> 3) % MASCOT_COLOR_SWATCHES.length];
  const eyes = MASCOT_EYE_OPTIONS[(hash >>> 6) % MASCOT_EYE_OPTIONS.length].id;
  return { shape, color, eyes };
}

/**
 * Resolves the active SVG mascot visual for a frontend helper or backend agent ID.
 * Falls back cleanly to each agent's unique default shape, accent color, and eyes.
 */
export function resolveAgentMascotDesign(
  appearance: Pick<AgentAppearanceSettings, 'mascotDesigns' | 'agentAssignments'> | undefined,
  agentOrHelperId: string,
  defaultColor?: string
): ResolvedMascotVisual {
  const rawLower = agentOrHelperId.trim().toLowerCase();
  const backendId = toBackendAgentId(agentOrHelperId);
  const knownFrontendId = findKnownFrontendHelperId(agentOrHelperId);
  const assignments = appearance?.agentAssignments ?? {};
  const assignedId =
    assignments[backendId] ??
    (knownFrontendId ? assignments[knownFrontendId] : undefined) ??
    assignments[rawLower];

  const customDesigns = appearance?.mascotDesigns ?? [];
  const matched = findMascotDesignById(customDesigns, assignedId);
  if (matched) {
    return {
      shape: matched.shape,
      color: matched.color,
      eyes: matched.eyes,
      assignedDesign: matched,
    };
  }

  return resolveDefaultAgentLook(agentOrHelperId, defaultColor);
}

export function buildCustomDesignId(name: string, existingIds: Iterable<string>): string {
  const used = new Set(Array.from(existingIds, (id) => id.toLowerCase()));
  const baseSlug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  const prefix = `custom-${baseSlug || 'mascot'}`;
  if (!used.has(prefix) && !STARTER_MASCOT_PRESETS.some((p) => p.id === prefix)) {
    return prefix;
  }
  let suffix = 2;
  while (used.has(`${prefix}-${suffix}`)) {
    suffix += 1;
  }
  return `${prefix}-${suffix}`;
}
