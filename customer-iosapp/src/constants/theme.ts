import { Platform } from 'react-native';

export interface ThemePalette {
  background: string;
  surface: string;
  surfaceElevated: string;
  surfacePressed: string;
  border: string;
  borderStrong: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  primary: string;
  primaryPressed: string;
  primarySoft: string;
  onPrimary: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  info: string;
  infoSoft: string;
}

export const Colors: Record<'light' | 'dark', ThemePalette> = {
  light: {
    background: '#FCF9F4',
    surface: '#FFFFFF',
    surfaceElevated: '#F6EFE4',
    surfacePressed: '#EBDCCA',
    border: '#E5D5C1',
    borderStrong: '#D3BA9B',
    text: '#27160C',
    textSecondary: '#6D472C',
    textMuted: '#845A3A',
    primary: '#9C4A11',
    primaryPressed: '#7C380B',
    primarySoft: '#FFF3E6',
    onPrimary: '#FFFFFF',
    success: '#15803D',
    successSoft: '#DCFCE7',
    warning: '#B45309',
    warningSoft: '#FEF3C7',
    danger: '#B91C1C',
    dangerSoft: '#FEE2E2',
    info: '#0369A1',
    infoSoft: '#E0F2FE',
  },
  dark: {
    background: '#140E0A',
    surface: '#1F1712',
    surfaceElevated: '#2A1F18',
    surfacePressed: '#362820',
    border: '#3D2D23',
    borderStrong: '#523C2F',
    text: '#F6EFE4',
    textSecondary: '#D6C2B0',
    textMuted: '#BC9E82',
    primary: '#D97724',
    primaryPressed: '#B85D19',
    primarySoft: '#332012',
    onPrimary: '#FFFFFF',
    success: '#4ADE80',
    successSoft: '#143522',
    warning: '#FBBF24',
    warningSoft: '#3A280C',
    danger: '#FCA5A5',
    dangerSoft: '#3C1518',
    info: '#38BDF8',
    infoSoft: '#0C2B3E',
  },
};

export const Fonts = Platform.select({
  ios: {
    sans: 'System',
    rounded: 'ui-rounded',
    mono: 'Menlo',
  },
  default: {
    sans: 'sans-serif',
    rounded: 'sans-serif',
    mono: 'monospace',
  },
});

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const Radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  full: 9999,
} as const;
