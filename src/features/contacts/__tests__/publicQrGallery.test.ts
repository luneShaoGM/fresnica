import { createPublicQrGallerySession } from '../publicQrGallery';

const owner = () => ({ isCurrent: jest.fn(() => true), onResult: jest.fn() });
const address = { status: 'address', address: 'G' + 'A'.repeat(55) } as const;

it('accepts one current session and ignores old and duplicate results', () => {
  const session = createPublicQrGallerySession(() => true, jest.fn());
  const first = owner();
  const second = owner();
  const closeFirst = session.open(first);
  expect(closeFirst).toBeDefined();
  expect(session.open(second)).toBeUndefined();
  session.finish(first, address);
  expect(session.open(second)).toBeDefined();
  closeFirst?.();
  session.finish(first, address);
  session.finish(second, address);
  expect(first.onResult.mock.calls).toEqual([[address]]);
  expect(second.onResult.mock.calls).toEqual([[address]]);
});

it('does not return a result after background, route retirement, or cancellation', () => {
  let foreground = true;
  const session = createPublicQrGallerySession(() => foreground, jest.fn());
  const first = owner();
  session.open(first);
  foreground = false;
  session.finish(first, address);
  expect(first.onResult).not.toHaveBeenCalled();
  expect(session.open(first)).toBeUndefined();
  foreground = true;
  const second = owner();
  session.open(second);
  second.isCurrent.mockReturnValue(false);
  session.finish(second, address);
  expect(second.onResult).not.toHaveBeenCalled();
  const third = owner();
  session.open(third)?.();
  session.finish(third, address);
  expect(third.onResult).not.toHaveBeenCalled();
});

it('rejects a non-public value even if the native adapter reports an address', () => {
  const session = createPublicQrGallerySession(() => true, jest.fn());
  const target = owner();
  session.open(target);
  session.finish(target, { status: 'address', address: 'S' + 'A'.repeat(55) });
  expect(target.onResult.mock.calls).toEqual([[{ status: 'invalid' }]]);
});

it('isolates recovery data from public requests and releases before reporting', () => {
  const session = createPublicQrGallerySession(() => true, jest.fn());
  const recovery = { ...owner(), kind: 'mnemonic' as const };
  const pub = owner();
  const opaqueFixture = { status: 'recovery' as const, value: 'synthetic-only' };
  session.open(pub);
  session.finish(pub, opaqueFixture);
  expect(pub.onResult.mock.calls).toEqual([[{ status: 'invalid' }]]);
  session.open(recovery);
  session.finish(recovery, address);
  expect(recovery.onResult.mock.calls).toEqual([[{ status: 'invalid' }]]);
  session.open(recovery);
  session.finish(recovery, { status: 'recovery', value: 'x'.repeat(1025) });
  expect(recovery.onResult.mock.calls[1]).toEqual([{ status: 'invalid' }]);
  session.open(recovery);
  session.finish(recovery, opaqueFixture);
  session.finish(recovery, opaqueFixture);
  expect(recovery.onResult).toHaveBeenCalledTimes(3);
  expect(recovery.onResult.mock.calls[2]).toEqual([opaqueFixture]);
  const retired = session.open(recovery);
  expect(session.isCurrent(recovery)).toBe(true);
  retired?.();
  expect(session.isCurrent(recovery)).toBe(false);
  session.finish(recovery, opaqueFixture);
  expect(recovery.onResult).toHaveBeenCalledTimes(3);
});
