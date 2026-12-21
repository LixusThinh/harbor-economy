// client/src/render/palette.ts
// Sunset maritime diorama palette anchored on:
// Indigo #302959, Ocean #102944, Teal #66e5dc, Coral #ff896b, Cream #fff1cf.
// Preserves all existing PALETTE and BuildingStyle exports for compatibility.

export const PALETTE = {
  // Core art-direction anchors
  indigo: '#302959',
  indigoDeep: '#1d183b',
  indigoMid: '#433875',
  ocean: '#102944',
  oceanDeep: '#091a2e',
  oceanMid: '#183a5c',
  teal: '#66e5dc',
  tealDeep: '#2b8a91',
  coral: '#ff896b',
  coralDeep: '#c95c4b',
  cream: '#fff1cf',
  creamWarm: '#f5d79e',

  // Sky & atmosphere
  skyZenith: '#1b1738',
  skyUpper: '#302959',
  skyMid: '#6b3e6b',
  skyHorizon: '#ff896b',
  skyGlow: '#fff1cf',
  mountainFar: '#27214a',
  mountainNear: '#362d61',

  // Terrain & architectural materials (sunset-lit warm/cool balance)
  land: '#d8be92',
  landShadow: '#7b6457',
  cliffSun: '#c49772',
  cliffShade: '#4a3d5c',
  cliffBase: '#292c49',
  grass: '#5e8c61',
  grassAlt: '#6d9b68',
  grassEdge: '#446d52',
  road: '#cbb08a',
  roadShade: '#967c6a',

  // Water compatibility aliases
  sea: '#183a5c',
  seaDeep: '#102944',
  seaFoam: '#b9f3ee',

  // Structural materials
  wood: '#8a5a44',
  woodDark: '#4f3330',
  woodLight: '#c98e6b',
  stoneTop: '#ded3c2',
  stoneSun: '#f0dfbe',
  stoneShade: '#696282',
  roof: '#e67860',
  roofDark: '#9d4344',
  wheat: '#f3c969',
  wheatDark: '#c98e3b',
  accent: '#ff896b',
  text: '#22213d',
  textMuted: '#585c78',
  white: '#fffdf7',
  sail: '#fff1cf',
  orisRoof: '#463f7a',
  orisWall: '#e7dac6',
  shadowCast: 'rgba(18, 17, 42, 0.34)',
} as const;

export interface BuildingStyle {
  shortLabel: string;
  top: string;
  left: string;
  right: string;
  roofAccent: string;
  height: number;
}

const DEFAULT_BUILDING_STYLE: BuildingStyle = {
  shortLabel: 'Xưởng',
  top: '#d4c8b8',
  left: '#7e7694',
  right: '#b09e94',
  roofAccent: PALETTE.coral,
  height: 22,
};

export const BUILDING_STYLES: Record<string, BuildingStyle> = {
  nong_tra_lua: {
    shortLabel: 'Lúa',
    top: '#f2c864',
    left: '#ba893c',
    right: '#deab52',
    roofAccent: '#ff896b',
    height: 12,
  },
  coi_xay: {
    shortLabel: 'Cối xay',
    top: '#efe2c8',
    left: '#837b99',
    right: '#c7b4a1',
    roofAccent: '#ff896b',
    height: 32,
  },
  lo_banh: {
    shortLabel: 'Lò bánh',
    top: '#ff896b',
    left: '#96474d',
    right: '#d96e5b',
    roofAccent: '#fff1cf',
    height: 23,
  },
  lam_truong: {
    shortLabel: 'Lâm tr.',
    top: '#4e835c',
    left: '#2f5349',
    right: '#3f6e52',
    roofAccent: '#c98e6b',
    height: 20,
  },
  xuong_cua: {
    shortLabel: 'X.Cưa',
    top: '#c48d68',
    left: '#6e4942',
    right: '#9c684f',
    roofAccent: '#fff1cf',
    height: 22,
  },
  ben_ca: {
    shortLabel: 'Bến cá',
    top: '#66e5dc',
    left: '#2a6f7d',
    right: '#41a6ad',
    roofAccent: '#fff1cf',
    height: 18,
  },
  don_dien_bong: {
    shortLabel: 'Bông',
    top: '#f7efd8',
    left: '#8f8b9e',
    right: '#cfc5b6',
    roofAccent: '#66e5dc',
    height: 14,
  },
  xuong_det: {
    shortLabel: 'X.Dệt',
    top: '#8c69a8',
    left: '#493769',
    right: '#6d508a',
    roofAccent: '#fff1cf',
    height: 25,
  },
  don_dien_mia: {
    shortLabel: 'Mía',
    top: '#9bc46a',
    left: '#527848',
    right: '#78a359',
    roofAccent: '#fff1cf',
    height: 16,
  },
  xuong_rum: {
    shortLabel: 'X.Rum',
    top: '#e89b5a',
    left: '#8a4c3e',
    right: '#c47448',
    roofAccent: '#fff1cf',
    height: 26,
  },
};

export function getBuildingStyle(id: string): BuildingStyle {
  return BUILDING_STYLES[id] ?? { ...DEFAULT_BUILDING_STYLE, shortLabel: id.slice(0, 7) };
}
