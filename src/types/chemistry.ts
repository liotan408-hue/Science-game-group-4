export type ReagentCategory = 'liquid' | 'solid' | 'indicator';

export type ToolId = 'stirrer' | 'burner' | 'filter' | 'magnet' | 'separator';

export type SolubilityType =
  | 'solvent'
  | 'soluble'
  | 'insoluble'
  | 'immiscible'
  | 'emulsifier'
  | 'reactive'
  | 'colloid';

export interface ReagentDef {
  id: string;
  name: string;
  formula: string;
  category: ReagentCategory;
  colorHex: string;
  particleColorHex?: string;
  density: number; // g/cm^3 relative
  solubility: SolubilityType;
  magnetic?: boolean;
  ph?: number;
  unitLabel: string;
  description: string;
  book8Note: string;
}

export interface ToolDef {
  id: ToolId;
  name: string;
  shortAction: string;
  description: string;
  book8Note: string;
  accentHex: string;
}

export type MixtureClassification =
  | 'Empty Vessel'
  | 'Pure Substance'
  | 'Homogeneous Solution'
  | 'Heterogeneous Suspension'
  | 'Immiscible Layers'
  | 'Emulsified Mixture'
  | 'Solid-Solid Mixture'
  | 'Chemical Reaction'
  | 'Crystallized Residue';

export type BeakerMood = 'idle' | 'happy' | 'curious' | 'fizzy' | 'hot' | 'sparkle';

export interface BeakerState {
  items: Record<string, number>;
  temperature: number; // 20 - 100 C
  isHeating: boolean;
  isStirring: boolean;
  stirAmount: number; // 0 - 1 accumulated mixing
  evaporation: number; // 0 - 1 fraction of water evaporated
  dissolveProgress: Record<string, number>; // 0 - 1 per soluble solid
  precipitateSettled: number; // 0 - 1
  lastActionLabel: string;
  lastActionTime: number;
  chromatographyTested: boolean;
}

export interface SolidVisualGroup {
  id: string;
  name: string;
  color: string;
  count: number;
  dissolvedRatio: number; // 0 = solid visible, 1 = fully dissolved
  magnetic: boolean;
  settled: boolean;
  crystal?: boolean;
}

export interface SimulationSnapshot {
  classification: MixtureClassification;
  isChemicalChange: boolean;
  title: string;
  summary: string;
  observation: string;
  equation?: string;
  separationTip: string;
  liquidLevel: number; // 0 - 1
  liquidColor: string;
  liquidOpacity: number; // 0.15 clear -> 0.96 opaque
  hasHoneyLayer: boolean;
  honeyLevel: number;
  hasGlycerinLayer: boolean;
  glycerinLevel: number;
  hasOilLayer: boolean;
  oilColor: string;
  oilEmulsified: boolean;
  vortexIntensity: number; // 0 - 1 swirl dip when stirring
  solidGroups: SolidVisualGroup[];
  bubbleRate: number; // 0 - 1
  foamLevel: number; // 0 - 1
  steamRate: number; // 0 - 1
  precipitateColor: string | null;
  precipitateAmount: number; // 0 - 1
  crystalColor: string | null;
  crystalAmount: number; // 0 - 1
  phLevel: number;
  discoveryId: string | null;
  beakerMood: BeakerMood;
}

export interface DiscoveryEntry {
  id: string;
  title: string;
  category: 'Mixture' | 'Separation' | 'Chemical Change' | 'Test';
  classification: MixtureClassification;
  formulaOrEquation: string;
  explanation: string;
  keyTakeaway: string;
  xpReward: number;
  accentHex: string;
}

export interface GuidedChallenge {
  id: string;
  number: number;
  title: string;
  topic: string;
  objective: string;
  hint: string;
  steps: string[];
  targetDiscoveryId: string;
  suggestedItems: string[];
  suggestedTools: ToolId[];
  xpReward: number;
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  xpReward: number;
}

export interface SavedMixture {
  id: string;
  name: string;
  classification: MixtureClassification;
  items: Record<string, number>;
  liquidColor: string;
  liquidOpacity: number;
  hasOilLayer: boolean;
  hasHoneyLayer: boolean;
  hasGlycerinLayer: boolean;
  precipitateColor: string | null;
  crystalColor: string | null;
  phLevel: number;
  temperature: number;
  savedAt: number;
}

export interface PlayerProgress {
  xp: number;
  level: number;
  completedChallenges: string[];
  unlockedDiscoveries: string[];
  unlockedAchievements: string[];
  experimentsRun: number;
  separationsPerformed: number;
  savedMixtures: SavedMixture[];
}

export type GameMode = 'guided' | 'sandbox';

export type GameScreenState = 'TITLE_MENU' | 'PLAYING' | 'PAUSED' | 'VICTORY';
