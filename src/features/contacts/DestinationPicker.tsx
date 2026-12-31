import { compactAccountAvatarSize } from '@ui/components/AccountIdentityCard/styles';
import { AccountAvatar } from './AccountAvatar';
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import type { AccountRecord } from '@capabilities/account/types';
import { searchContacts } from '@capabilities/contacts/contacts';
import { AccountIdentityCard } from '@ui/components';
import { ListSearchField } from '@ui/components/ListQueryHeader';
import { formatPublicAddress } from '@ui/formatPublicAddress';
import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../locale';
import { contactError, contactRecipient, destinationAccounts, type ContactBook, type Recipient } from './contactBook';
import { createStyles } from './styles';
import { useContactList } from './useContactList';
import { SendPartyPickerSheet } from './SendPartyPickerSheet';

function ambiguousAddressPreviews(entries: readonly { address: string }[]) {
  const seen = new Map<string, string>();
  const ambiguous = new Set<string>();
  for (const { address } of entries) {
    const preview = formatPublicAddress(address);
    const previous = seen.get(preview);
    if (previous && previous !== address) ambiguous.add(preview);
    seen.set(preview, address);
  }
  return ambiguous;
}

export function DestinationPicker({
  book,
  accounts,
  excludedAddress,
  onSelect,
  onClose,
}: Readonly<{
  book: ContactBook;
  accounts: readonly AccountRecord[];
  excludedAddress?: string;
  onSelect(recipient: Recipient): void;
  onClose(): void;
}>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string>();
  const { contacts, failed } = useContactList(book);
  const isEligible = ({ address }: { address: string }) => address !== excludedAddress;
  const eligibleContacts = contacts.filter(isEligible);
  const eligibleAccounts = accounts.filter(isEligible);
  const candidates = destinationAccounts(eligibleAccounts, book.network.id, '');
  const ambiguous = ambiguousAddressPreviews([...eligibleContacts, ...candidates]);
  const matches = searchContacts(eligibleContacts, query);
  const own = query ? destinationAccounts(candidates, book.network.id, query) : candidates;
  const needsFullAddress = (address: string) => ambiguous.has(formatPublicAddress(address));
  const copyAddress = (address: string) => {
    void book.copyPublicText(address).catch(caught => setError(contactError(caught, t)));
  };
  return (
    <SendPartyPickerSheet title={t('contacts.choose')} onClose={onClose}
      header={<ListSearchField label={t('contacts.search')} value={query} onChangeText={setQuery} />}>
        {failed || error ? (
          <Text accessibilityRole="alert" style={styles.error}>
            {error ?? t('contacts.error.storage')}
          </Text>
        ) : null}
        <View>
          <Text accessibilityRole="header" style={styles.destinationHeading}>{t('settings.addressBook')}</Text>
          {matches.map(contact => (
            <AccountIdentityCard
              key={contact.id}
              avatar={<AccountAvatar address={contact.address} size={compactAccountAvatarSize} />}
              address={contact.address}
              name={contact.name}
              label={t('settings.addressBook')}
              presentation="selectable"
              appearance="recipient"
              fullAddress={needsFullAddress(contact.address)}
              onLongPress={() => copyAddress(contact.address)}
              memoText={contact.memo ? `${t(`send.memo.type.${contact.memo.type}`)}: ${contact.memo.value}` : undefined}
              onPress={() => {
                try {
                  const recipient = contactRecipient(book, contact.id);
                  if (isEligible(recipient)) onSelect(recipient);
                } catch (caught) {
                  setError(contactError(caught, t));
                }
              }}
            />
          ))}
        </View>
        <View>
          <Text accessibilityRole="header" style={styles.destinationHeading}>{t('settings.accounts')}</Text>
          {own.map(account => (
            <AccountIdentityCard
              key={account.id}
              avatar={<AccountAvatar address={account.address} size={compactAccountAvatarSize} />}
              address={account.address}
              name={account.label}
              label={t('settings.accounts')}
              presentation="selectable"
              appearance="recipient"
              fullAddress={needsFullAddress(account.address)}
              onLongPress={() => copyAddress(account.address)}
              onPress={() => onSelect({ address: account.address })}
            />
          ))}
        </View>
        {!failed && !matches.length && !own.length ? <Text style={styles.hint}>{t('contacts.noMatches')}</Text> : null}
    </SendPartyPickerSheet>
  );
}
