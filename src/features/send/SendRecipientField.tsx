import { compactAccountAvatarSize } from '@ui/components/AccountIdentityCard/styles';
import React from 'react';
import type { AccountRecord } from '@capabilities/account/types';
import { validatePaymentMemo } from '@capabilities/payment/preparePayment';
import { resolveLocalIdentityDisplay } from '@capabilities/contacts/resolveLocalIdentity';
import { AccountIdentityCard } from '@ui/components';
import { NativeIconButton } from '@ui/components/NativeIconButton';
import { AppIcon } from '@ui/components/AppIcon';
import { useLocalization } from '../../locale';
import { AccountAvatar } from '../contacts/AccountAvatar';
import type { ContactBook, Recipient } from '../contacts/contactBook';
import { useContactList } from '../contacts/useContactList';

type Props = Recipient &
  Readonly<{
    book: ContactBook;
    accounts: readonly AccountRecord[];
    active: boolean;
    onClear(): void;
  }>;

export function SendRecipientField({ address, memo, book, accounts, active, onClear }: Props) {
  const { t } = useLocalization();
  const { contacts } = useContactList(book);
  // A partial Memo is editable, but cannot identify a saved contact.
  let displayMemo: Recipient['memo'];
  try {
    displayMemo = validatePaymentMemo(memo);
  } catch {
    displayMemo = undefined;
  }
  const identity = resolveLocalIdentityDisplay({
    address,
    memo: displayMemo,
    contacts: memo && !displayMemo ? [] : contacts,
    accounts,
    networkId: book.network.id,
  });
  return (
    <AccountIdentityCard
      presentation="compact-card"
      externalLabel
      label=""
      name={identity.source === 'address' ? '' : identity.name}
      address={address}
      avatar={<AccountAvatar address={address} active={active} size={compactAccountAvatarSize} />}
      trailing={
        <NativeIconButton
          label={t('send.recipient.change')}
          icon={<AppIcon name="close" />}
          disabled={!active}
          onPress={onClear}
        />
      }
    />
  );
}
