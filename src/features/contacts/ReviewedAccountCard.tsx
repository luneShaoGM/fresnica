import React from 'react';
import type { AccountRecord } from '@capabilities/account/types';
import { ParticipantCard } from './ParticipantCard';
import type { ContactBook } from './contactBook';

type Props = Readonly<{
  book?: ContactBook;
  account: AccountRecord;
  address: string;
  networkId: string;
  label: string;
  active: boolean;
  forceFullAddress?: boolean;
}>;

/** Only use wallet identity for the exact reviewed address and network.
 * Callers retain their original raw-address row when no local match exists.
 */
export function renderReviewedAccountCard({ book, account, address, networkId, label, active, forceFullAddress }: Props) {
  if (!book || account.address !== address || account.networkId !== networkId || book.network.id !== networkId) return null;
  return (
    <ParticipantCard
      key={JSON.stringify([networkId, address])}
      book={book}
      accounts={[account]}
      address={address}
      label={label}
      active={active}
      editable={false}
      details="review"
      compact
      inline
      detailPlacement="primary"
      externalLabel
      forceFullAddress={forceFullAddress}
    />
  );
}
