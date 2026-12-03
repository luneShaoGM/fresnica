import React from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { PassphrasePrompt } from '@ui/components/PassphrasePrompt/PassphrasePrompt';
import {
  changeWalletPassphrase,
  type RecoveryManagementDependencies,
} from '@capabilities/application-security/recoveryManagement';

jest.mock('@capabilities/application-security/recoveryManagement', () => ({ changeWalletPassphrase: jest.fn() }));
jest.mock('@ui/components', () => ({ Screen: () => null, Button: () => null }));
jest.mock('@ui/components/PassphraseInput', () => ({ PassphraseInput: () => null }));
jest.mock('@ui/components/PassphrasePrompt/PassphrasePrompt', () => ({ PassphrasePrompt: () => null }));
jest.mock('../../../../locale', () => ({ useLocalization: () => ({ t: (key: string) => key }) }));
jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme');
  return { ...actual, useThemedStyles: (factory: (theme: unknown) => unknown) => factory(actual.defaultTheme) };
});
const states: unknown[] = [],
  refs: Array<{ current: unknown }> = [];
let si = 0,
  ri = 0,
  installed = false;
let cleanup: (() => void) | undefined;
jest.spyOn(React, 'useState').mockImplementation(((initial: unknown) => {
  const i = si++;
  if (!(i in states)) states[i] = initial;
  return [
    states[i],
    (value: unknown) => {
      states[i] = typeof value === 'function' ? (value as (old: unknown) => unknown)(states[i]) : value;
    },
  ];
}) as typeof React.useState);
jest.spyOn(React, 'useRef').mockImplementation(((initial: unknown) => {
  const i = ri++;
  return refs[i] ?? (refs[i] = { current: initial });
}) as typeof React.useRef);
jest.spyOn(React, 'useCallback').mockImplementation(callback => callback);
jest.spyOn(React, 'useEffect').mockImplementation(effect => {
  if (!installed) {
    installed = true;
    cleanup = effect() || undefined;
  }
});
const { ChangePassphraseScreen } = require('../ChangePassphraseScreen') as typeof import('../ChangePassphraseScreen');
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(r => {
    resolve = r;
  });
  return { resolve, promise };
}
function fixture() {
  let lifecycle!: (state: AppStateStatus) => void;
  const priorState = AppState.currentState;
  AppState.currentState = 'active';
  const subscription = jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
    lifecycle = listener;
    return { remove: jest.fn() };
  });
  const onChanged = jest.fn();
  const dependencies = {} as RecoveryManagementDependencies;
  type Props = {
    label?: string;
    disabled?: boolean;
    onPress?: () => Promise<void>;
    onTextChange?: (v: string) => void;
    onPresenceChange?: (v: boolean) => void;
    children?: React.ReactNode;
  };
  const render = () => {
    si = ri = 0;
    const root = ChangePassphraseScreen({ active: true, dependencies, onChanged, onBack: jest.fn() });
    const nodes: React.ReactElement<Props>[] = [];
    const visit = (node: React.ReactNode) => {
      if (!React.isValidElement<Props>(node)) return;
      nodes.push(node);
      React.Children.forEach(node.props.children, visit);
    };
    visit(root);
    return {
      fields: nodes.filter(n => n.type !== PassphrasePrompt && n.props.onPresenceChange).map(n => n.props),
      change: nodes.find(n => n.props.onPress && n.props.label === 'recovery.change')!.props,
      prompt: nodes.find(n => n.type === PassphrasePrompt)!.props as React.ComponentProps<typeof PassphrasePrompt>,
    };
  };
  const prepare = () => {
    render().fields.forEach(field => {
      field.onTextChange?.('amber river under quiet moon');
      field.onPresenceChange!(true);
    });
  };
  const submit = () => {
    render().prompt.onPresenceChange(true);
    return render().prompt.onConfirm() as unknown as Promise<void>;
  };
  render();
  const inputs = [0, 1, 2].map(i => {
    const input = {
      clear: jest.fn(),
      consume: jest.fn(
        () => ['existing fixture passphrase', 'amber river under quiet moon', 'amber river under quiet moon'][i],
      ),
    };
    refs[i].current = input;
    return input;
  });
  return {
    render,
    inputs,
    prepare,
    submit,
    onChanged,
    lifecycle: (state: AppStateStatus) => {
      AppState.currentState = state;
      lifecycle(state);
    },
    close: () => {
      cleanup?.();
      subscription.mockRestore();
      AppState.currentState = priorState;
    },
  };
}
beforeEach(() => {
  states.length = refs.length = 0;
  installed = false;
  cleanup = undefined;
  jest.mocked(changeWalletPassphrase).mockReset();
});
it('leaves only the new password fields inline and dismisses the verification without changing anything', async () => {
  const h = fixture();
  try {
    expect(h.render().fields.map(field => field.label)).toEqual(['recovery.new', 'recovery.confirm']);
    expect(h.render().prompt.visible).toBe(false);
    h.prepare();
    expect(h.render().change.disabled).toBe(false);
    h.render().change.onPress!();
    expect(h.render().prompt.visible).toBe(true);
    expect(h.render().prompt.label).toBe('recovery.current');
    const retiredConfirm = h.render().prompt.onConfirm;
    h.render().prompt.onCancel();
    expect(h.render().prompt.visible).toBe(false);
    retiredConfirm();
    expect(changeWalletPassphrase).not.toHaveBeenCalled();
    expect(h.inputs[0].clear).toHaveBeenCalled();
    expect(h.render().change.disabled).toBe(false);
  } finally {
    h.close();
  }
});

it.each([false, true])(
  'inactive cancellation releases retained inputs and isolates old settlement (settles during retry=%s)',
  async duringRetry => {
    const first = deferred(),
      second = deferred();
    jest.mocked(changeWalletPassphrase).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const h = fixture();
    try {
      h.prepare();
      h.render().change.onPress!();
      expect(h.render().fields.every(field => field.disabled)).toBe(true);
      expect(changeWalletPassphrase).not.toHaveBeenCalled();
      const oldRequest = h.submit();
      const firstInput = jest.mocked(changeWalletPassphrase).mock.calls[0][1];
      expect(firstInput).toMatchObject({
        currentPassphrase: 'existing fixture passphrase',
        newPassphrase: 'amber river under quiet moon',
        confirmation: 'amber river under quiet moon',
        shortPassphraseRiskAccepted: false,
      });
      const signal = firstInput.signal;
      h.lifecycle('inactive');
      expect(signal.aborted).toBe(true);
      expect(h.render().fields.every(field => !field.disabled)).toBe(true);
      expect(h.render().change.disabled).toBe(true);
      h.inputs.forEach(input => expect(input.clear).toHaveBeenCalled());
      if (!duringRetry) {
        first.resolve();
        await oldRequest;
      }
      h.lifecycle('active');
      h.prepare();
      expect(h.render().change.disabled).toBe(false);
      h.render().change.onPress!();
      const retry = h.submit();
      if (duringRetry) {
        first.resolve();
        await oldRequest;
      }
      expect(h.onChanged).not.toHaveBeenCalled();
      expect(h.render().fields.every(field => field.disabled)).toBe(true);
      second.resolve();
      await retry;
      expect(h.onChanged).toHaveBeenCalledTimes(1);
      expect(h.render().fields.every(field => !field.disabled)).toBe(true);
    } finally {
      h.close();
    }
  },
);
