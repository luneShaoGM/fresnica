import React from 'react';
import { Keyboard, StyleSheet, Text, View } from 'react-native';

import { AndroidKeyboardViewport } from '../AndroidKeyboardViewport';

let mockSubscribe: (notify: () => void) => () => void;
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useSyncExternalStore: (subscribe: typeof mockSubscribe, snapshot: () => unknown) => {
    mockSubscribe = subscribe;
    return snapshot();
  },
}));

afterEach(() => jest.restoreAllMocks());

it('keeps one flex viewport, capped by the current IME top independently of prior layouts or input', () => {
  let top: number | undefined;
  jest.spyOn(Keyboard, 'metrics').mockImplementation(() =>
    top === undefined ? undefined : { screenX: 0, screenY: top, width: 360, height: 800 - top },
  );
  const field = React.createElement(Text, {}, 'input fixture');
  const render = () => {
    const root = AndroidKeyboardViewport({ children: field, style: { flex: 1 } });
    expect(root.type).toBe(View);
    expect(root.props.children).toBe(field);
    return StyleSheet.flatten(root.props.style);
  };
  expect(render()).toEqual({ flex: 1 });
  // Native may deliver another IME height before RN has measured the adjusted
  // view. A flex upper bound cannot feed an already-shortened height back in.
  for (const next of [500, 498, 498, 500, 500]) {
    top = next;
    expect(render()).toEqual({ flex: 1, maxHeight: next });
  }
  // Removing the cap restores flex. Reopening while the IME is already up uses
  // the cached metrics without waiting for another keyboardDidShow.
  top = undefined;
  expect(render()).toEqual({ flex: 1 });
  top = 480;
  expect(render()).toEqual({ flex: 1, maxHeight: 480 });
  const remove = jest.fn();
  const listen = jest.spyOn(Keyboard, 'addListener').mockReturnValue({ remove });
  const notify = jest.fn();
  const unsubscribe = mockSubscribe(notify);
  expect(listen.mock.calls).toEqual([['keyboardDidShow', notify], ['keyboardDidHide', notify]]);
  unsubscribe();
  expect(remove).toHaveBeenCalledTimes(2);
});
