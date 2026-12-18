import { AppState, TextInput } from 'react-native';
import { SensitiveInputVisibility } from '@ui/components/PassphraseInput/SensitiveInputVisibility';
import { PassphraseInput } from '@ui/components/PassphraseInput';
import { SensitiveTextInput } from '../SensitiveTextInput';
import { appStatePort, nodes, renderForwardRef, sensitiveField, SensitiveFlowHarness } from './sensitiveFlowHarness';

jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useState: jest.fn(), useRef: jest.fn(), useEffect: jest.fn(), useLayoutEffect: jest.fn(), useCallback: jest.fn(), useImperativeHandle: jest.fn(),
}));
jest.mock('@react-navigation/native', () => ({ useFocusEffect: jest.fn(), useIsFocused: jest.fn() }));

it.each([false, true])('keeps visible/secure input outside React state and consumes native text synchronously (secure=%s)', secureTextEntry => {
  const changed = jest.fn();
  const field = sensitiveField({ secureTextEntry, multiline: !secureTextEntry, onTextChange: changed });
  field.type('sensitive-test-material');
  expect(field.handle.current!.read()).toBe('sensitive-test-material');
  expect(JSON.stringify(field.render())).not.toContain('sensitive-test-material');
  expect(field.h.states).toEqual([false]);
  expect(field.handle.current!.consume()).toBe('sensitive-test-material');
  expect(field.native.read()).toBe('');
  expect(field.handle.current!.read()).toBe('');
  expect(changed).toHaveBeenLastCalledWith('');
  field.type('replacement-material');
  field.close();
  expect(field.native.read()).toBe('');
  expect(field.handle.current!.read()).toBe('');
});

it('reveals an explicitly masked field only on demand, then masks it on background, disable and clear', () => {
  const lifecycle = appStatePort();
  const previous = AppState.currentState;
  AppState.currentState = 'active';
  const field = sensitiveField({ secureTextEntry: true, accessibilityLabel: 'Private key' });
  const render = () => {
    const all = nodes(field.render());
    return {
      input: all.find(node => node.type === TextInput)!.props,
      toggle: all.find(node => node.type === SensitiveInputVisibility)!.props.onToggle as () => void,
    };
  };
  try {
    field.type('synthetic-secret');
    expect(render().input.secureTextEntry).toBe(true);
    render().toggle();
    expect(render().input.secureTextEntry).toBe(false);
    expect(field.handle.current!.read()).toBe('synthetic-secret');
    lifecycle.change('background');
    expect(render().input.secureTextEntry).toBe(true);
    lifecycle.change('active');
    expect(render().input.secureTextEntry).toBe(true);
    render().toggle();
    const disabled = field.render({ secureTextEntry: true, editable: false });
    expect(nodes(disabled).find(node => node.type === TextInput)?.props.secureTextEntry).toBe(true);
    const restored = field.render({ secureTextEntry: true, accessibilityLabel: 'Private key' });
    expect(nodes(restored).find(node => node.type === TextInput)?.props.secureTextEntry).toBe(true);
    render().toggle();
    expect(field.handle.current!.consume()).toBe('synthetic-secret');
    expect(render().input.secureTextEntry).toBe(true);
    expect(field.native.read()).toBe('');
  } finally {
    field.close();
    AppState.currentState = previous;
    lifecycle.close();
  }
});

it('leaves the visible multiline recovery phrase field unchanged, without a visibility control', () => {
  const field = sensitiveField({ multiline: true });
  const input = field.render();
  expect(input.type).toBe(TextInput);
  expect(input.props).toMatchObject({ multiline: true });
  expect(nodes(input).some(node => node.type === SensitiveInputVisibility)).toBe(false);
  field.close();
});

it.each(['private key', 'passphrase'])('masks the next %s after the user deletes all text', kind => {
  const lifecycle = appStatePort();
  const previous = AppState.currentState;
  AppState.currentState = 'active';
  const h = new SensitiveFlowHarness();
  const render = () => nodes(h.render(() => kind === 'private key'
    ? renderForwardRef(SensitiveTextInput, { secureTextEntry: true }, null)
    : renderForwardRef(PassphraseInput, { allowVisibilityToggle: true, disabled: false, onPresenceChange: jest.fn() }, null)));
  const input = () => render().find(node => node.type === TextInput)!.props;
  const type = (value: string) => (input().onChangeText as (text: string) => void)(value);
  try {
    type('first');
    (render().find(node => node.type === SensitiveInputVisibility)!.props.onToggle as () => void)();
    type('f');
    expect(input().secureTextEntry).toBe(false);
    type('');
    expect(input().secureTextEntry).toBe(true);
    type('replacement');
    expect(input().secureTextEntry).toBe(true);
  } finally {
    h.unmount();
    AppState.currentState = previous;
    lifecycle.close();
  }
});
