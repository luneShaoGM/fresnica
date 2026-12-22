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
