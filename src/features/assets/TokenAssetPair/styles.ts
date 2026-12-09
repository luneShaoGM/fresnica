import { StyleSheet } from 'react-native';

const slotSize = 40;
export const pairIconSize = 22;
const inset = (slotSize - 32) / 2;

export const styles = StyleSheet.create({
  pair: { width: slotSize, height: slotSize, flexShrink: 0 },
  first: { position: 'absolute', top: inset, left: inset },
  second: { position: 'absolute', bottom: inset, right: inset },
});
