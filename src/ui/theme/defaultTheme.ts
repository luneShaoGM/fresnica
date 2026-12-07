import {defaultThemeColors} from './colors';
import {interfaceFlowTheme} from './interfaceFlowTheme';
import type {AppTheme} from './types';

export const defaultTheme = interfaceFlowTheme({
  colors: defaultThemeColors,
  spacing: {
    xs: 4,
    sm: 8,
    md: 16,
    lg: 20,
    xl: 28,
    xxl: 40,
  },
  radii: {
    sm: 6,
    md: 10,
    lg: 14,
    pill: 999,
  },
  elevation: {
    low: {offsetY: 2, opacity: 0.08, radius: 4, androidElevation: 2},
    medium: {offsetY: 6, opacity: 0.12, radius: 12, androidElevation: 6},
    high: {offsetY: 12, opacity: 0.18, radius: 24, androidElevation: 12},
  },
  typography: {
    eyebrow: {fontSize: 11, lineHeight: 14, fontWeight: '700'},
    title: {fontSize: 28, lineHeight: 34, fontWeight: '700'},
    sectionTitle: {fontSize: 18, lineHeight: 22, fontWeight: '700'},
    body: {fontSize: 16, lineHeight: 22, fontWeight: '400'},
    label: {fontSize: 14, lineHeight: 18, fontWeight: '600'},
    caption: {fontSize: 12, lineHeight: 16, fontWeight: '400'},
    button: {fontSize: 15, lineHeight: 19, fontWeight: '700'},
  },
  statusBarContent: 'dark',
} as const satisfies AppTheme);
