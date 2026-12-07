import type { AppTheme } from './types';

// Colors from the designer's Interface Flow 1.1 light/dark preview, applied as the wallet-wide default.
const light = {
  background: '#F9F9FB', surface: '#FFFFFF', surfaceMuted: '#FFFFFF',
  textPrimary: '#1A1C1D', textSecondary: '#3F4942', textTertiary: '#8A948E',
  border: '#E3E3E5', separatorSubtle: '#EDEEF0',
  actionPrimary: '#0F7954', actionPrimaryPressed: '#0C6748', onActionPrimary: '#FFFFFF',
  actionPrimarySubtle: '#E6F2EC', onActionPrimarySubtle: '#075C43',
  positive: '#075C43',
} as const;
const dark = {
  background: '#101312', surface: '#171B19', surfaceMuted: '#202623',
  textPrimary: '#F4F7F5', textSecondary: '#C5CEC8', textTertiary: '#8E9A93',
  border: '#303934', separatorSubtle: '#252C28',
  actionPrimary: '#00CA8A', actionPrimaryPressed: '#00A875', onActionPrimary: '#101312',
  actionPrimarySubtle: '#20372D', onActionPrimarySubtle: '#B2F5DC',
  positive: '#B2F5DC',
} as const;

export function interfaceFlowTheme(base: AppTheme): AppTheme {
  const palette = base.statusBarContent === 'light' ? dark : light;
  return {
    ...base,
    colors: {
      ...base.colors, ...palette, primary: palette.actionPrimary,
      actionPrimarySoft: palette.actionPrimarySubtle,
      actionPrimaryMuted: palette.actionPrimarySubtle,
      onActionPrimaryMuted: palette.onActionPrimarySubtle,
      actionPrimaryDecoration: palette.actionPrimarySubtle,
      actionPrimaryOutline: palette.actionPrimary,
      actionPrimaryTrack: palette.actionPrimarySubtle,
    },
  };
}
