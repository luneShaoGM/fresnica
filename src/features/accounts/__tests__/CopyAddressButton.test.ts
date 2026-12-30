import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, Text } from 'react-native';
import { AppIcon } from '@ui/components/AppIcon';
import { CopyAddressButton } from '../CopyAddressButton';

jest.mock('@fresnica/ui-native', () => ({ Button: () => null }));
jest.mock('react', () => {
  const actual = jest.requireActual('react') as typeof import('react');
  return {
    ...actual,
    useState: jest.fn(),
    useContext: () => undefined,
    useRef: (initial: unknown) => ({ current: initial }),
    useEffect: jest.fn(),
  };
});
jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme') as typeof import('@ui/theme');
  return {
    ...actual,
    useAppTheme: () => actual.defaultTheme,
    useThemedStyles: (factory: (theme: typeof actual.defaultTheme) => unknown) => factory(actual.defaultTheme),
  };
});
jest.mock('../../../locale', () => ({ useLocalization: () => ({ t: (key: string) => key }) }));
const mockedUseState = useState as unknown as jest.Mock;
const setStatus = jest.fn();

beforeEach(() => {
  jest.replaceProperty(Platform, 'OS', 'android');
  jest
    .spyOn(AccessibilityInfo, 'announceForAccessibility')
    .mockImplementation(() => undefined)
    .mockClear();
  jest.mocked(useEffect).mockReset();
  setStatus.mockReset();
  mockedUseState.mockReturnValue(['idle', setStatus]);
});

afterEach(() => {
  jest.restoreAllMocks();
});

it('copies only the full selected address after a tap and reports success', async () => {
  const copyPublicText = jest.fn(async () => undefined);
  const full = 'M' + 'A'.repeat(68);
  const root = CopyAddressButton({ address: full, copyPublicText });
  expect(copyPublicText).not.toHaveBeenCalled();
  const [addressText, button] = root.props.children[0].props.children;
  expect(addressText.type).toBe(Text);
  expect(addressText.props.children).toBe('MAAA...AAAA');
  expect(addressText.props.accessibilityLabel).toBe(full);
  expect(button.type).toBe(Pressable);
  expect(button.props.accessibilityLabel).toBe('accounts.copy.action');
  await root.props.children[0].props.children[1].props.onPress();
  expect(copyPublicText).toHaveBeenCalledTimes(1);
  expect(copyPublicText).toHaveBeenCalledWith(full);
  expect(setStatus.mock.calls).toEqual([['copying'], ['copied']]);
});

it('shows the full address in a detail or collision row', () => {
  const address = 'G' + 'B'.repeat(55);
  const tree = CopyAddressButton({ address, copyPublicText: jest.fn(), numberOfLines: 0 });
  const text = tree.props.children[0].props.children[0];
  expect(text.props.children).toBe(address);
  expect(text.props.selectable).toBe(true);
});

it('expands a shortened address without changing the distinct copy action', async () => {
  const address = 'G' + 'B'.repeat(55);
  const copyPublicText = jest.fn();
  const setExpanded = jest.fn();
  mockedUseState.mockReturnValueOnce([false, setExpanded]);
  const root = CopyAddressButton({ address, copyPublicText, expandableAddress: true });
  const [text, copy] = root.props.children[0].props.children;
  expect(text.props.accessibilityState.expanded).toBe(false);
  expect(text.props.children.props.children).toBe('GBBB...BBBB');
  text.props.onPress();
  expect(setExpanded.mock.calls[0][0](false)).toBe(true);
  expect(copyPublicText).not.toHaveBeenCalled();
  await copy.props.onPress();
  expect(copyPublicText).toHaveBeenCalledWith(address);
  mockedUseState.mockReturnValueOnce([true, setExpanded]);
  const expanded = CopyAddressButton({ address, copyPublicText, expandableAddress: true });
  expect(expanded.props.children[0].props.children[0].props.children.props.children).toBe(address);
});

it('centers the visible address and copy icon in a compact row with extra touch padding', async () => {
  const address = 'G' + 'B'.repeat(55);
  const copyPublicText = jest.fn(async () => undefined);
  mockedUseState.mockReturnValueOnce([false, jest.fn()]);
  const root = CopyAddressButton({
    address, copyPublicText, expandableAddress: true, appearance: 'interface-flow', compactInline: true,
  });
  const [text, copy] = root.props.children[0].props.children;
  expect(text.props.style[0]).toBe(false);
  expect(text.props.children.props.children).toBe('GBBB...BBBB');
  expect(copy.props.children.props.size).toBe(14);
  expect(text.props.style.at(-1)).toMatchObject({ minHeight: 24, justifyContent: 'center' });
  expect(copy.props.style({ pressed: false })[0]).toMatchObject({ width: 44 });
  expect(copy.props.style({ pressed: false })[2]).toMatchObject({ height: 24 });
  expect(copy.props.hitSlop).toEqual({ top: 10, bottom: 10 });
  await copy.props.onPress();
  expect(copyPublicText).toHaveBeenCalledWith(address);
});

it('keeps an order ID exact, selectable and labeled as an order rather than an address', async () => {
  const id = '9007199254740993';
  const copyPublicText = jest.fn(async () => undefined);
  const root = CopyAddressButton({ address: id, copyPublicText, kind: 'order-id', appearance: 'interface-flow' });
  const [text, button] = root.props.children[0].props.children;
  expect(text.props).toMatchObject({ children: id, selectable: true });
  expect(button.props.accessibilityLabel).toBe('market.copyOrderId.action');
  await button.props.onPress();
  expect(copyPublicText).toHaveBeenCalledWith(id);
});

it('handles a failed write without exposing the error and allows retry', async () => {
  const copyPublicText = jest.fn().mockRejectedValueOnce(new Error('native details')).mockResolvedValueOnce(undefined);
  const root = CopyAddressButton({ address: 'GSECOND', copyPublicText });
  await root.props.children[0].props.children[1].props.onPress();
  expect(setStatus).toHaveBeenLastCalledWith('error');
  mockedUseState.mockReturnValue(['error', setStatus]);
  const retry = CopyAddressButton({ address: 'GSECOND', copyPublicText });
  await retry.props.children[0].props.children[1].props.onPress();
  expect(copyPublicText.mock.calls).toEqual([['GSECOND'], ['GSECOND']]);
  expect(setStatus).toHaveBeenLastCalledWith('copied');
});

it('disables repeated copying while the write is pending', async () => {
  mockedUseState.mockReturnValue(['copying', setStatus]);
  const copyPublicText = jest.fn();
  const root = CopyAddressButton({ address: 'GADDRESS', copyPublicText });
  expect(root.props.children[0].props.children[1].props.disabled).toBe(true);
  await root.props.children[0].props.children[1].props.onPress();
  expect(copyPublicText).not.toHaveBeenCalled();
});

it.each(['copied', 'error'])('renders accessible %s feedback', status => {
  mockedUseState.mockReturnValue([status, setStatus]);
  const root = CopyAddressButton({ address: 'GADDRESS', copyPublicText: jest.fn() });
  const feedback = root.props.children[1];
  expect(feedback.type).toBe(Text);
  expect(feedback.props.accessibilityLiveRegion).toBe('polite');
  expect(feedback.props.children).toBe(status === 'copied' ? 'accounts.copy.success' : 'accounts.copy.error');
});

it('keeps the existing hash display but copies the complete original value', async () => {
  const hash = 'abcdef0123456789'.repeat(4);
  const copyPublicText = jest.fn(async () => undefined);
  const root = CopyAddressButton({ address: hash, copyPublicText, kind: 'transaction-hash' });
  const [text, button] = root.props.children[0].props.children;
  expect(text.props.children).toBe('abcd...6789');
  expect(text.props.accessibilityLabel).toBe(hash);
  expect(button.props.accessibilityLabel).toBe('activity.detail.hashCopy.action');
  expect(copyPublicText).not.toHaveBeenCalled();
  await button.props.onPress();
  expect(copyPublicText).toHaveBeenCalledWith(hash);
  expect(setStatus.mock.calls).toEqual([['copying'], ['copied']]);
});

it.each(['copied', 'error'])('uses hash-specific accessible %s feedback', status => {
  mockedUseState.mockReturnValue([status, setStatus]);
  const root = CopyAddressButton({
    address: 'abcdef0123456789'.repeat(4),
    copyPublicText: jest.fn(),
    kind: 'transaction-hash',
  });
  const feedback = root.props.children[1];
  expect(feedback.props.accessibilityLiveRegion).toBe('polite');
  expect(feedback.props.children).toBe(
    status === 'copied' ? 'activity.detail.hashCopy.success' : 'activity.detail.hashCopy.error',
  );
});

const copyCases = [
  ['address', 'MFULL-MUXED-ADDRESS', 'accounts.copy'],
  ['order-id', '9007199254740993', 'market.copyOrderId'],
  ['transaction-hash', 'abcdef0123456789'.repeat(4), 'activity.detail.hashCopy'],
] as const;

describe.each(copyCases)('%s copy accessibility', (kind, address, messageKey) => {
  it('announces each completed iOS copy and never the pending state or copied value', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    let resolveCopy!: () => void;
    const copyPublicText = jest.fn(
      () =>
        new Promise<void>(resolve => {
          resolveCopy = resolve;
        }),
    );
    const root = CopyAddressButton({ address, copyPublicText, kind });
    const pending = root.props.children[0].props.children[1].props.onPress();
    expect(copyPublicText).toHaveBeenCalledWith(address);
    expect(AccessibilityInfo.announceForAccessibility).not.toHaveBeenCalled();
    resolveCopy();
    await pending;
    expect(setStatus).toHaveBeenLastCalledWith('copied');
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledTimes(1);
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(messageKey + '.success');
    mockedUseState.mockReturnValue(['copied', setStatus]);
    const copied = CopyAddressButton({ address, copyPublicText, kind });
    expect(copied.props.children[1].props.children).toBe(messageKey + '.success');
    expect(copied.props.children[1].props.accessibilityLiveRegion).toBeUndefined();
    const repeated = copied.props.children[0].props.children[1].props.onPress();
    resolveCopy();
    await repeated;
    expect(jest.mocked(AccessibilityInfo.announceForAccessibility).mock.calls).toEqual([
      [messageKey + '.success'],
      [messageKey + '.success'],
    ]);
  });

  it('announces the localized iOS failure and retry success without native error details', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const copyPublicText = jest
      .fn()
      .mockRejectedValueOnce(new Error('private diagnostic'))
      .mockResolvedValueOnce(undefined);
    const root = CopyAddressButton({ address, copyPublicText, kind });
    await root.props.children[0].props.children[1].props.onPress();
    expect(setStatus).toHaveBeenLastCalledWith('error');
    mockedUseState.mockReturnValue(['error', setStatus]);
    const retry = CopyAddressButton({ address, copyPublicText, kind });
    expect(retry.props.children[1].props.children).toBe(messageKey + '.error');
    expect(retry.props.children[1].props.accessibilityLiveRegion).toBeUndefined();
    await retry.props.children[0].props.children[1].props.onPress();
    expect(copyPublicText.mock.calls).toEqual([[address], [address]]);
    expect(setStatus).toHaveBeenLastCalledWith('copied');
    expect(jest.mocked(AccessibilityInfo.announceForAccessibility).mock.calls).toEqual([
      [messageKey + '.error'],
      [messageKey + '.success'],
    ]);
  });

  it('keeps the Android live region and does not issue a second explicit announcement', async () => {
    const copyPublicText = jest.fn().mockRejectedValueOnce(new Error('native error')).mockResolvedValueOnce(undefined);
    await CopyAddressButton({ address, copyPublicText, kind }).props.children[0].props.children[1].props.onPress();
    mockedUseState.mockReturnValue(['error', setStatus]);
    const failed = CopyAddressButton({ address, copyPublicText, kind });
    expect(failed.props.children[1].props.accessibilityLiveRegion).toBe('polite');
    expect(failed.props.children[1].props.children).toBe(messageKey + '.error');
    await failed.props.children[0].props.children[1].props.onPress();
    mockedUseState.mockReturnValue(['copied', setStatus]);
    const copied = CopyAddressButton({ address, copyPublicText, kind });
    expect(copied.props.children[1].props.accessibilityLiveRegion).toBe('polite');
    expect(copied.props.children[1].props.children).toBe(messageKey + '.success');
    expect(AccessibilityInfo.announceForAccessibility).not.toHaveBeenCalled();
  });

  it('suppresses a late iOS copy announcement after the keyed row unmounts', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    let unmount: (() => void) | undefined;
    jest.mocked(useEffect).mockImplementation(effect => {
      const cleanup = effect();
      if (typeof cleanup === 'function') unmount = cleanup;
    });
    let resolveCopy!: () => void;
    const copyPublicText = jest.fn(
      () =>
        new Promise<void>(resolve => {
          resolveCopy = resolve;
        }),
    );
    const pending = CopyAddressButton({
      address,
      copyPublicText,
      kind,
    }).props.children[0].props.children[1].props.onPress();
    expect(unmount).toBeDefined();
    unmount?.();
    resolveCopy();
    await pending;
    expect(AccessibilityInfo.announceForAccessibility).not.toHaveBeenCalled();
    expect(setStatus.mock.calls).toEqual([['copying']]);
  });
});

it('shows the full wrapping hash beside the inline copy button in Send details', async () => {
  const hash = 'abcdef0123456789'.repeat(4);
  const copyPublicText = jest.fn(async () => undefined);
  const root = CopyAddressButton({ address: hash, copyPublicText, kind: 'transaction-hash', fullHash: true });
  const [text, button] = root.props.children[0].props.children;
  expect(text.props).toMatchObject({ children: hash, selectable: true });
  expect(text.props.numberOfLines).toBeUndefined();
  await button.props.onPress();
  expect(copyPublicText).toHaveBeenCalledWith(hash);
});

it('uses the visual contract Lucide copy icon without changing the full address', async () => {
  const address = 'G' + 'C'.repeat(55);
  const copyPublicText = jest.fn().mockResolvedValue(undefined);
  const root = CopyAddressButton({ address, copyPublicText, appearance: 'interface-flow', numberOfLines: 0 });
  const [text, button] = root.props.children[0].props.children;
  expect(text.props.children).toBe(address);
  expect(button.props.children.type).toBe(AppIcon);
  expect(button.props.children.props).toMatchObject({ name: 'copy', size: 20 });
  await button.props.onPress();
  expect(copyPublicText).toHaveBeenCalledWith(address);
});

it('copies the exact address from a separate compact control and announces its result', async () => {
  const address = 'G' + 'A'.repeat(55);
  const copyPublicText = jest.fn(async () => undefined);
  const button = CopyAddressButton({ address, copyPublicText, iconOnly: true });
  expect(button.type).toBe(Pressable);
  expect(button.props.accessibilityLabel).toBe('accounts.copy.action');
  expect(button.props.children).toMatchObject({ type: AppIcon, props: { name: 'copy' } });
  expect(copyPublicText).not.toHaveBeenCalled();
  await button.props.onPress();
  expect(copyPublicText).toHaveBeenCalledWith(address);
  expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith('accounts.copy.success');
});

it('keeps a failed compact copy retryable without exposing platform error details', async () => {
  const copyPublicText = jest.fn().mockRejectedValueOnce(new Error('native details')).mockResolvedValueOnce(undefined);
  const props = { address: 'GADDRESS', copyPublicText, iconOnly: true };
  await CopyAddressButton(props).props.onPress();
  expect(setStatus).toHaveBeenLastCalledWith('error');
  mockedUseState.mockReturnValue(['error', setStatus]);
  const retry = CopyAddressButton(props);
  expect(retry.props.accessibilityHint).toBe('accounts.copy.error');
  expect(retry.props.children).toMatchObject({ type: AppIcon, props: { name: 'warning' } });
  await retry.props.onPress();
  expect(setStatus).toHaveBeenLastCalledWith('copied');
});


it('copies the full transaction hash from the shared compact icon and uses hash-specific feedback', async () => {
  const hash = 'abcdef0123456789'.repeat(4);
  const copyPublicText = jest.fn(async () => undefined);
  const button = CopyAddressButton({ address: hash, copyPublicText, kind: 'transaction-hash', iconOnly: true });
  expect(button.props.accessibilityLabel).toBe('activity.detail.hashCopy.action');
  await button.props.onPress();
  expect(copyPublicText).toHaveBeenCalledWith(hash);
  expect(setStatus.mock.calls).toEqual([['copying'], ['copied']]);
});


it('copies an entire generic public identifier rather than its shortened preview', async () => {
  const value = '00000000' + 'a'.repeat(64);
  const copyPublicText = jest.fn(async () => undefined);
  const button = CopyAddressButton({address:value, kind:'identifier', iconOnly:true, copyPublicText});
  expect(button.props.accessibilityLabel).toBe('activity.detail.idCopy.action');
  await button.props.onPress();
  expect(copyPublicText).toHaveBeenCalledWith(value);
});
