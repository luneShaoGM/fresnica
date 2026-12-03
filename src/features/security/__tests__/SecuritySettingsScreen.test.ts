jest.mock('@fresnica/ui-native', () => ({ Button: () => null }));
import React from 'react';
import { AppState, Platform, type AppStateStatus } from 'react-native';
import { SecuritySettingsScreen } from '../SecuritySettingsScreen';
import {
  DEFAULT_SECURITY_PREFERENCES,
  type SecuritySettings,
} from '@capabilities/application-security/securitySettings';
let mockRefs: Array<{ current: unknown }> = [];
let mockCleanup: (() => void) | undefined;
let mockStateIndex = 0;
let mockPatch: Partial<typeof DEFAULT_SECURITY_PREFERENCES> = { biometricUnlock: false };
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useState: (initial: unknown) => [mockStateIndex++ === 0 ? mockPatch : initial, jest.fn()],
  useRef: (initial: unknown) => {
    const ref = { current: initial };
    mockRefs.push(ref);
    return ref;
  },
  useSyncExternalStore: (_subscribe: unknown, get: () => unknown) => get(),
  useEffect: (effect: () => (() => void) | undefined) => {
    mockCleanup = effect();
  },
}));
jest.mock('@ui/components', () => ({ AppModal: () => null, Button: () => null, ListRow: () => null }));
jest.mock('@ui/components/PassphraseInput', () => ({ PassphraseInput: () => null }));
jest.mock('../../../locale', () => ({ useLocalization: () => ({ t: (key: string) => key }) }));
jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme');
  return { ...actual, useThemedStyles: (factory: (theme: unknown) => unknown) => factory(actual.defaultTheme) };
});
it.each(['inactive', 'unmount'] as const)(
  'clears transient credentials and cancels an outstanding save on %s',
  async reason => {
    mockRefs = [];
    mockStateIndex = 0;
    mockPatch = { biometricUnlock: false };
    let lifecycle!: (state: AppStateStatus) => void;
    const subscription = jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
      lifecycle = listener;
      return { remove: jest.fn() };
    });
    let finish!: () => void;
    const update = jest.fn(
      () =>
        new Promise<void>(resolve => {
          finish = resolve;
        }),
    );
    const settings = {
      subscribe: jest.fn(),
      getSnapshot: () => DEFAULT_SECURITY_PREFERENCES,
      requiresPassphrase: () => true,
      update,
    } as unknown as SecuritySettings;
    const root = SecuritySettingsScreen({ onClose: jest.fn(), settings, active: true });
    const input = { consume: jest.fn(() => 'transient-test-credential'), clear: jest.fn() };
    mockRefs[0].current = input;
    let save!: () => Promise<void>;
    const visit = (node: React.ReactNode) => {
      if (!React.isValidElement<{ label?: string; onPress?: () => Promise<void>; children?: React.ReactNode }>(node))
        return;
      if (node.props.label === 'security.settings.save') save = node.props.onPress!;
      React.Children.forEach(node.props.children, visit);
    };
    visit(root);
    const pending = save();
    const signal = jest.mocked(settings.update).mock.calls[0][2];
    expect(input.consume).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(root)).not.toContain('transient-test-credential');
    if (reason === 'inactive') lifecycle('inactive');
    else mockCleanup?.();
    expect(signal.aborted).toBe(true);
    expect(input.clear).toHaveBeenCalled();
    finish();
    await pending;
    mockCleanup?.();
    subscription.mockRestore();
  },
);

it('shows fresh passphrase only for a changed protected setting and omits per-account Recovery', () => {
  const settings = {
    subscribe: jest.fn(),
    getSnapshot: () => DEFAULT_SECURITY_PREFERENCES,
    requiresPassphrase: () => true,
    update: jest.fn(),
  } as unknown as SecuritySettings;
  const nodes = (patch: typeof mockPatch) => {
    mockStateIndex = 0;
    mockPatch = patch;
    const root = SecuritySettingsScreen({ onClose: jest.fn(), settings, active: true, onChangePassphrase: jest.fn() });
    const found: React.ReactElement<{ label?: string; title?: string; children?: React.ReactNode }>[] = [];
    const visit = (node: React.ReactNode) => {
      if (!React.isValidElement<{ label?: string; title?: string; children?: React.ReactNode }>(node)) return;
      found.push(node);
      React.Children.forEach(node.props.children, visit);
    };
    visit(root);
    return found;
  };
  expect(nodes({}).some(node => node.props.label === 'recovery.current')).toBe(false);
  expect(nodes({}).some(node => node.props.label === 'security.settings.save')).toBe(false);
  expect(nodes({ biometricUnlock: false }).some(node => node.props.label === 'security.settings.save')).toBe(true);
  expect(nodes({ biometricUnlock: false }).some(node => node.props.label === 'recovery.current')).toBe(true);
  expect(nodes({ biometricUnlock: true }).some(node => node.props.label === 'recovery.current')).toBe(false);
  expect(nodes({}).some(node => node.props.title === 'recovery.change')).toBe(true);
  expect(nodes({}).some(node => node.props.label?.startsWith('recovery.title'))).toBe(false);
});

it.each([false, true])('labels the iOS setting as recording protection, with Developer Mode %s', developerMode => {
  const platform = Object.getOwnPropertyDescriptor(Platform, 'OS');
  Object.defineProperty(Platform, 'OS', { configurable: true, value: 'ios' });
  const subscription = jest.spyOn(AppState, 'addEventListener').mockReturnValue({ remove: jest.fn() });
  try {
    mockStateIndex = 0;
    mockPatch = {};
    const settings = {
      subscribe: jest.fn(),
      getSnapshot: () => DEFAULT_SECURITY_PREFERENCES,
      requiresPassphrase: () => true,
    } as unknown as SecuritySettings;
    const root = SecuritySettingsScreen({ onClose: jest.fn(), settings, developerMode });
    const labels: string[] = [];
    let captureSwitch: { disabled?: boolean; value?: boolean } | undefined;
    const visit = (node: React.ReactNode) => {
      if (
        !React.isValidElement<{
          title?: string;
          children?: React.ReactNode;
          trailing?: React.ReactElement<{ disabled?: boolean; value?: boolean }>;
        }>(node)
      )
        return;
      if (node.props.title) labels.push(node.props.title);
      if (node.props.title === 'security.settings.captureIOS') captureSwitch = node.props.trailing?.props;
      React.Children.forEach(node.props.children, visit);
    };
    visit(root);
    expect(labels).toContain('security.settings.captureIOS');
    expect(labels).not.toContain('security.settings.capture');
    expect(captureSwitch).toMatchObject({ value: true, disabled: !developerMode });
  } finally {
    mockCleanup?.();
    subscription.mockRestore();
    if (platform) Object.defineProperty(Platform, 'OS', platform);
  }
});
