jest.mock('@fresnica/ui-native', () => ({ Button: () => null }));
import React from 'react';
import { ListRow } from '@ui/components';
import { GeneralSettingsScreen } from '../GeneralSettingsScreen';
import { ImageThemeSettingsScreen, ThemeSettingsScreen } from '../ThemeSettingsScreen/ThemeSettingsScreen';
import { SessionLogsScreen } from '../SessionLogsScreen/SessionLogsScreen';
import type { NetworkSettings } from '@capabilities/network/createNetworkSettings';
let mockCleanup: (() => void) | undefined;
const mockUpdate = jest.fn();
let mockLocale = 'en';
let mockFexPreference: boolean | undefined;
let mockPalette: { primary: string; secondary: string } | undefined;
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useState: (value: unknown) => [value, jest.fn()],
  useRef: (value: unknown) => ({ current: value }),
  useEffect: (effect: () => (() => void) | undefined) => {
    mockCleanup = effect();
  },
  useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
}));
jest.mock('../generalPreferences', () => ({
  useGeneralPreferences: () => ({
    controller: { update: mockUpdate },
    preferences: {
      ...jest.requireActual('@capabilities/preferences/generalPreferences').DEFAULT_GENERAL_PREFERENCES,
      activityFexShortcut: mockFexPreference,
      imagePalette: mockPalette,
    },
  }),
}));
jest.mock('@ui/components', () => ({ Button: () => null, ListRow: () => null }));
jest.mock('../../../locale', () => ({
  useLocalization: () => ({ t: (key: string) => key, locale: mockLocale, locales: [] }),
}));
jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme');
  return { ...actual, useThemedStyles: (factory: (theme: unknown) => unknown) => factory(actual.defaultTheme) };
});
function hasLogSessionRow(root: React.ReactNode): boolean {
  if (!React.isValidElement<{ title?: string; subtitle?: string; children?: React.ReactNode }>(root)) return false;
  if (root.type === ListRow && root.props.title === 'preferences.sessionId' && root.props.subtitle === 'example-session') return true;
  return React.Children.toArray(root.props.children).some(hasLogSessionRow);
}
function find(root: React.ReactNode, label: string): (() => Promise<void>) | undefined {
  if (!React.isValidElement<{ label?: string; onPress?: () => Promise<void>; children?: React.ReactNode }>(root))
    return;
  if (root.props.label === label) return root.props.onPress;
  for (const child of React.Children.toArray(root.props.children)) {
    const hit = find(child, label);
    if (hit) return hit;
  }
}
beforeEach(() => {
  mockUpdate.mockClear();
  mockCleanup = undefined;
  mockLocale = 'en';
  mockFexPreference = undefined;
  mockPalette = undefined;
});
it('starts a service-owned picker that survives gate unmount, but cancels on explicit back or blur', async () => {
  const selection = {
    getSnapshot: () => ({ busy: false, error: false }),
    subscribe: jest.fn(),
    start: jest.fn(async () => {}),
    cancel: jest.fn(),
    close: jest.fn(),
  };
  const onBack = jest.fn();
  const root = ImageThemeSettingsScreen({ active: true, selection, onBack });
  await find(root, 'preferences.pickImage')?.();
  expect(selection.start).toHaveBeenCalledTimes(1);
  mockCleanup?.();
  expect(selection.cancel).not.toHaveBeenCalled();
  root.props.onBack();
  expect(selection.cancel).toHaveBeenCalledTimes(1);
  expect(onBack).toHaveBeenCalledTimes(1);
  ImageThemeSettingsScreen({ active: false, selection, onBack });
  expect(selection.cancel).toHaveBeenCalledTimes(2);
  expect(mockUpdate).not.toHaveBeenCalled();
});
it('exports only an explicit developer-mode session snapshot and gates disabled mode', async () => {
  const share = jest.fn(async () => undefined),
    source = { exportSession: jest.fn(() => '{safe-events}'), clear: jest.fn() };
  const settings = {
    subscribe: jest.fn(),
    getSnapshot: () => ({ preferences: { developerMode: true } }),
  } as unknown as NetworkSettings;
  const root = SessionLogsScreen({ source, settings, share, sessionId: 'example-session', active: true, onBack: jest.fn() });
  expect(hasLogSessionRow(root)).toBe(true);
  expect(share).not.toHaveBeenCalled();
  expect(root.props.action?.label).toBe('preferences.refresh');
  root.props.action?.onPress();
  expect(source.exportSession).toHaveBeenCalled();
  await find(root, 'preferences.export')?.();
  expect(share).toHaveBeenCalledWith('{safe-events}');
  mockCleanup?.();
  const disabled = SessionLogsScreen({
    sessionId: 'example-session',
    source,
    settings: {
      ...settings,
      getSnapshot: () => ({ preferences: { developerMode: false } }),
    } as unknown as NetworkSettings,
    share,
    active: true,
    onBack: jest.fn(),
  });
  expect(hasLogSessionRow(disabled)).toBe(false);
  expect(find(disabled, 'preferences.export')).toBeUndefined();
  expect(disabled.props.action).toBeUndefined();
  mockCleanup?.();
});

type SwitchProps = { children?: React.ReactNode; title?: string; value: boolean; onValueChange: (value: boolean) => void };
function findFexSwitch(root: React.ReactNode): React.ReactElement<SwitchProps> | undefined {
  if (!React.isValidElement<{ title?: string; trailing?: React.ReactNode; children?: React.ReactNode }>(root)) return;
  if (React.isValidElement<SwitchProps>(root) && root.props.title === 'settings.activityFexShortcut') return root;
  for (const child of React.Children.toArray(root.props.children)) {
    const hit = findFexSwitch(child);
    if (hit) return hit;
  }
}
it.each(['zh', 'zh-TW'])('exposes a persisted FEX setting only for Chinese UI: %s', locale => {
  mockLocale = locale;
  const props = { onBack: jest.fn(), onOpenLanguage: jest.fn() };
  const initial = findFexSwitch(GeneralSettingsScreen(props));
  expect(initial?.props.value).toBe(true);
  initial?.props.onValueChange(false);
  expect(mockUpdate).toHaveBeenCalledWith({ activityFexShortcut: false });
  mockFexPreference = false;
  const off = findFexSwitch(GeneralSettingsScreen(props));
  expect(off?.props.value).toBe(false);
  off?.props.onValueChange(true);
  expect(mockUpdate).toHaveBeenLastCalledWith({ activityFexShortcut: true });
  mockLocale = 'en';
  expect(findFexSwitch(GeneralSettingsScreen(props))).toBeUndefined();
});


function all(root: React.ReactNode): React.ReactElement<{children?: React.ReactNode; accessibilityLabel?: string; accessibilityState?: {selected?: boolean}; onPress?: () => void}>[] {
  if (!React.isValidElement<{children?: React.ReactNode}>(root)) return [];
  return [root, ...React.Children.toArray(root.props.children).flatMap(all)];
}

it('shows three modes and an image-theme entry even without a saved image; opening it does not change the theme', () => {
  const openImage = jest.fn();
  const root = ThemeSettingsScreen({active: true, onBack: jest.fn(), onOpenImageTheme: openImage});
  const rows = all(root).filter(node => node.props.accessibilityState?.selected !== undefined);
  expect(rows.map(row => row.props.accessibilityLabel)).toEqual([
    'preferences.theme.light', 'preferences.theme.dark', 'preferences.theme.system', 'preferences.imageThemeTitle',
  ]);
  expect(rows.filter(row => row.props.accessibilityState?.selected)).toEqual([rows[2]]);
  rows[3]?.props.onPress?.();
  expect(openImage).toHaveBeenCalledTimes(1);
  expect(mockUpdate).not.toHaveBeenCalled();
  rows[1]?.props.onPress?.();
  expect(mockUpdate).toHaveBeenCalledWith({ theme: 'dark' });
});

it('displays an empty image-theme state first and derives previews only from an actual stored palette', () => {
  const render = () => ImageThemeSettingsScreen({active: true, onBack: jest.fn()});
  expect(all(render()).some(node => node.props.children === 'preferences.imageThemeEmpty')).toBe(true);
  expect(all(render()).some(node => node.props.children === 'preferences.imageThemePreview')).toBe(false);
  mockPalette = {primary:'#345678', secondary:'#765432'};
  const saved = render();
  expect(all(saved).some(node => node.props.children === '#345678')).toBe(true);
  expect(all(saved).map(node => node.props.accessibilityLabel)).toEqual(expect.arrayContaining(['preferences.theme.light','preferences.theme.dark']));
  find(saved, 'preferences.imageThemeUseSaved')?.();
  expect(mockUpdate).toHaveBeenCalledWith({theme:'image'});
});
