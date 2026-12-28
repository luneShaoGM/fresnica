import type { ContactBook, Recipient } from '../../contacts/contactBook';
import { SendRecipientField } from '../SendRecipientField';

jest.mock('../../../locale', () => ({ useLocalization: () => ({ t: (key: string) => key }) }));
jest.mock('../../contacts/useContactList', () => ({
  useContactList: () => ({
    contacts: [
      { address: 'GDEST', name: 'Plain' },
      { address: 'GDEST', name: 'Invoice', memo: { type: 'id', value: '42' } },
    ],
  }),
}));

function renderField(memo?: Recipient['memo']) {
  return SendRecipientField({
    address: 'GDEST',
    memo,
    accounts: [],
    book: { network: { id: 'testnet' } } as ContactBook,
    active: true,
    onClear: jest.fn(),
  }).props;
}

it.each([
  { type: 'text', value: '' },
  { type: 'text', value: '界'.repeat(10) },
  { type: 'id', value: '' },
  { type: 'id', value: '18446744073709551616' },
  { type: 'hash', value: 'abc' },
  { type: 'return', value: '00' },
] as const)('keeps an incomplete $type draft separate from saved identities', memo => {
  expect(renderField(memo)).toMatchObject({ address: 'GDEST', name: '' });
});

it('matches a complete typed Memo and restores the plain identity after removal', () => {
  expect(renderField({ type: 'id', value: '0042' }).name).toBe('Invoice');
  expect(renderField().name).toBe('Plain');
});
