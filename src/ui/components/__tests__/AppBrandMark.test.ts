import { Image } from 'react-native';
import { AppBrandMark } from '../AppBrandMark';

describe('shared Fresnica rocket logo', () => {
  it('uses a bundled local image at logical-point sizes without substituting old brand lettering', () => {
    const root = AppBrandMark();
    expect(root.type).toBe(Image);
    expect(root.props.source).toEqual(require('../../assets/brand/fresnicaMark.png'));
    expect(root.props.style).toEqual({ width: 32, height: 32 });
    expect(root.props.accessible).toBe(false);
    expect(root.props.resizeMode).toBe('contain');
    expect(AppBrandMark().props.style).toEqual(root.props.style);
  });
  it('uses the transparent vector on lock instead of the tiled Actions image', () => {
    const mark = AppBrandMark({ variant: 'lock', size: 86 });
    expect(mark.type).not.toBe(Image);
    expect(mark.props.size).toBe(86);
  });
  it('uses the designer’s tiled Actions rocket without changing the default logo', () => {
    const root = AppBrandMark({ variant: 'actions' });
    expect(root.props.source).toEqual(require('../../assets/brand/fresnicaActionsMark.png'));
    expect(root.props.style).toEqual({ width: 32, height: 32 });
    expect(root.props.accessible).toBe(false);
  });

});
