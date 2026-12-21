// client/src/render/palette.ts
// Bright casual-maritime palette inspired by GDD §11.2.

export const PALETTE = {
  land: '#F4E4C1',
  landShadow: '#DFCA9E',
  grass: '#7CB342',
  grassAlt: '#8BC34A',
  grassEdge: '#689F38',
  sea: '#4FC3F7',
  seaDeep: '#29B6F6',
  seaFoam: '#B3E5FC',
  wood: '#8D6E63',
  woodDark: '#6D4C41',
  woodLight: '#A1887F',
  roof: '#E57373',
  roofDark: '#C62828',
  wheat: '#FFD54F',
  wheatDark: '#FBC02D',
  accent: '#FF7043',
  text: '#37474F',
  textMuted: '#607D8B',
  white: '#FFFFFF',
  sail: '#FFFDF7',
  orisRoof: '#5C6BC0',
  orisWall: '#ECEFF1',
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
  shortLabel: 'C.Trình',
  top: '#B0BEC5',
  left: '#90A4AE',
  right: '#78909C',
  roofAccent: PALETTE.accent,
  height: 22,
};

export const BUILDING_STYLES: Record<string, BuildingStyle> = {
  nong_tra_lua: {
    shortLabel: 'Lúa',
    top: '#FFD54F',
    left: '#FBC02D',
    right: '#F9A825',
    roofAccent: '#8D6E63',
    height: 14,
  },
  coi_xay: {
    shortLabel: 'Cối xay',
    top: '#EFEBE9',
    left: '#D7CCC8',
    right: '#BCAAA4',
    roofAccent: '#8D6E63',
    height: 30,
  },
  lo_banh: {
    shortLabel: 'Lò bánh',
    top: '#E57373',
    left: '#C62828',
    right: '#AD1457',
    roofAccent: '#FFAB91',
    height: 24,
  },
  lam_truong: {
    shortLabel: 'Lâm tr.',
    top: '#558B2F',
    left: '#33691E',
    right: '#2E7D32',
    roofAccent: '#8D6E63',
    height: 20,
  },
  xuong_cua: {
    shortLabel: 'X.Cưa',
    top: '#A1887F',
    left: '#8D6E63',
    right: '#6D4C41',
    roofAccent: '#FF7043',
    height: 22,
  },
  ben_ca: {
    shortLabel: 'Bến cá',
    top: '#4DD0E1',
    left: '#00ACC1',
    right: '#00838F',
    roofAccent: '#FFE082',
    height: 18,
  },
  don_dien_bong: {
    shortLabel: 'Bông',
    top: '#FAFAFA',
    left: '#E0E0E0',
    right: '#BDBDBD',
    roofAccent: '#AED581',
    height: 15,
  },
  xuong_det: {
    shortLabel: 'X.Dệt',
    top: '#BA68C8',
    left: '#9C27B0',
    right: '#7B1FA2',
    roofAccent: '#F3E5F5',
    height: 25,
  },
  don_dien_mia: {
    shortLabel: 'Mía',
    top: '#AED581',
    left: '#7CB342',
    right: '#558B2F',
    roofAccent: '#DCE775',
    height: 16,
  },
  xuong_rum: {
    shortLabel: 'X.Rum',
    top: '#FFB74D',
    left: '#F57C00',
    right: '#E65100',
    roofAccent: '#8D6E63',
    height: 26,
  },
};

export function getBuildingStyle(id: string): BuildingStyle {
  return BUILDING_STYLES[id] ?? { ...DEFAULT_BUILDING_STYLE, shortLabel: id.slice(0, 7) };
}
