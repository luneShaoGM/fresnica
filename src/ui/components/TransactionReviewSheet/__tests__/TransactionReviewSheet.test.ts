import { TransactionReviewSheet } from '..';
import { BottomSheet } from '../../BottomSheet';

jest.mock('../../../../locale', () => ({ useLocalization: () => ({ t: (key: string) => key }) }));
jest.mock('react-native', () => ({
  View: 'View',
  StyleSheet: { create: (styles: unknown) => styles },
  useWindowDimensions: () => ({ height: 800 }),
}));
jest.mock('../../BottomSheet', () => ({ BottomSheet: 'BottomSheet' }));

it.each([true, false])('guards all sheet dismissal paths while busy=%s', busy => {
  const onClose = jest.fn();
  const sheet = TransactionReviewSheet({ onClose, busy, closeLabel: 'Back' });
  expect(sheet.type).toBe(BottomSheet);
  expect(sheet.props).toMatchObject({ title: 'review.title', visible: true, closeDisabled: busy, avoidAndroidKeyboard: true });
  sheet.props.onClose();
  expect(onClose).toHaveBeenCalledTimes(busy ? 0 : 1);
});

it('switches to the verification title only during authorization', () => {
  const sheet = TransactionReviewSheet({ authorizing: true, onClose: jest.fn(), busy: false, closeLabel: 'Back' });
  expect(sheet.props).toMatchObject({ title: 'passphrase.prompt.title', dismissAsBack: true, closeLabel: 'common.back' });
});
