import { defaultTheme } from '@ui/theme';
import { AppIcon } from '../AppIcon';
import { SmallChevron, SmallClock, SmallCopy, SmallLock, WalletActionIcon } from '../SmallIcons';

jest.mock('@ui/theme', () => {
  const actual = jest.requireActual('@ui/theme');
  return { ...actual, useAppTheme: () => actual.defaultTheme };
});

const color = defaultTheme.colors.actionPrimary;

it('uses the shared preview icon outlines without changing the decorative icon footprint', () => {
  expect(SmallChevron({ color })).toMatchObject({ type: AppIcon, props: { name: 'chevronDown', color, size: 20 } });
  expect(SmallChevron({ color, up: true })).toMatchObject({ type: AppIcon, props: { name: 'chevronUp', color, size: 20 } });
  expect(SmallClock({ color })).toMatchObject({ type: AppIcon, props: { name: 'clock', color, size: 18 } });
  expect(SmallLock({ color })).toMatchObject({ type: AppIcon, props: { name: 'lockKeyhole', color, size: 12 } });
  expect(SmallCopy({ color })).toMatchObject({ type: AppIcon, props: { name: 'copy', color, size: 14 } });
  expect(WalletActionIcon({ kind: 'swap', color, size: 18 })).toMatchObject({
    type: AppIcon, props: { name: 'arrowLeftRight', color, size: 18 },
  });
});

it('sets decorative glyphs to no fill without losing the explicitly filled favorite', () => {
  expect(AppIcon({ name: 'copy', color }).props).toMatchObject({ color, fill: 'none', accessible: false });
  expect(AppIcon({ name: 'starFilled', color }).props).toMatchObject({ color, fill: color, accessible: false });
});
