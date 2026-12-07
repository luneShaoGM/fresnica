import { themes } from '@fresnica/ui-native';
import { createAppearanceTheme } from '../appearanceTheme';
import { toNativeUiTheme } from '../toNativeUiTheme';

it.each([
  [false, '#F9F9FB', '#0F7954', '#0C6748', '#FFFFFF'],
  [true, '#101312', '#00CA8A', '#00A875', '#101312'],
] as const)('uses the same global default palette for app and packaged components (%s)', (dark, bg, primary, pressed, onPrimary) => {
  const app = createAppearanceTheme(dark);
  expect(app.colors).toMatchObject({ background: bg, primary, actionPrimary: primary, actionPrimaryPressed: pressed, onActionPrimary: onPrimary });
  const native = toNativeUiTheme(app, dark ? themes.dark : themes.light);
  expect(native.colors).toMatchObject({ background: bg, primary, primaryPressed: pressed, onPrimary });
});

it('uses a selected image palette for the same button roles rather than overriding it per route', () => {
  const app = createAppearanceTheme(false, { primary: '#254565', secondary: '#334455' });
  expect(app.colors.actionPrimary).toBe('#254550');
  expect(toNativeUiTheme(app, themes.light).colors.primary).toBe(app.colors.actionPrimary);
});
