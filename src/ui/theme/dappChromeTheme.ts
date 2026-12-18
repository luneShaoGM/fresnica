import { contrastText } from './appearanceTheme';
import type { AppTheme } from './types';

/** The page supplies only RGB paint. The wallet owns foregrounds and separators. */
export function createDappChromeTheme(background: `#${string}`, light: AppTheme, dark: AppTheme): AppTheme {
  const ink = contrastText(background);
  const darkInk = ink === '#000000';
  const base = darkInk ? light : dark;
  return {
    ...base,
    statusBarContent: darkInk ? 'dark' : 'light',
    colors: {
      ...base.colors,
      surface: background,
      textPrimary: ink,
      textSecondary: ink,
      textTertiary: ink,
      border: darkInk ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.24)',
    },
  };
}
