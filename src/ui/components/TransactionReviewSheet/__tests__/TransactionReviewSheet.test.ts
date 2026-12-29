import { TransactionReviewSheet } from '..';
import { BottomSheet } from '../../BottomSheet';

jest.mock('react-native', () => ({
  View: 'View',
  StyleSheet: { create: (styles: unknown) => styles },
  useWindowDimensions: () => ({ height: 800 }),
}));
jest.mock('../../BottomSheet', () => ({ BottomSheet: 'BottomSheet' }));

it.each([true, false])('guards all sheet dismissal paths while busy=%s', busy => {
  const onClose = jest.fn();
  const sheet = TransactionReviewSheet({ title: 'Review', onClose, busy, closeLabel: 'Back' });
  expect(sheet.type).toBe(BottomSheet);
  expect(sheet.props).toMatchObject({ title: 'Review', visible: true, closeDisabled: busy, avoidAndroidKeyboard: true });
  sheet.props.onClose();
  expect(onClose).toHaveBeenCalledTimes(busy ? 0 : 1);
});
