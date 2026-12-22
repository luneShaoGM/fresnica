import React from 'react';
import { useLocalization } from '../../locale';
import { scannedContactRecipient, type ContactBook, type ContactScanner, type Recipient } from './contactBook';
import { LocalQrScanSheet } from './LocalQrScanSheet';

export type ClassicAddressScanner = ContactScanner & Readonly<{
  isClassicAccountAddress: (value: string) => boolean;
}>;

type Props = Readonly<{
  active: boolean;
  onSelect(recipient: Recipient): void;
  onClose(): void;
}> & (
  | { book: ContactBook; scanner: ContactScanner }
  | { book?: never; scanner: ClassicAddressScanner }
);

export function RecipientScanSheet({ book, scanner, active, onSelect, onClose }: Props) {
  const addressOnly = !book && 'isClassicAccountAddress' in scanner;
  const { t } = useLocalization();
  return (
    <LocalQrScanSheet
      scanner={scanner}
      active={active}
      allowPublicGallery
      title={t('contacts.scan.title')}
      purpose={t(addressOnly ? 'accounts.add.watchOnly.scanPurpose' : 'send.scan.purpose')}
      invalidMessage={t(addressOnly ? 'accounts.add.watchOnly.scanInvalid' : 'contacts.scan.invalid')}
      onClose={onClose}
      onAccept={value => {
        if (book) onSelect(scannedContactRecipient(book, value));
        else if (addressOnly && /^G[A-Z2-7]{55}$/.test(value) && scanner.isClassicAccountAddress(value)) {
          // Watch-only accepts only a raw address, not a payment Request, URL, or secret.
          onSelect({ address: value });
        } else return false;
        return true;
      }}
    />
  );
}
