import { compactAccountAvatarSize } from '@ui/components/AccountIdentityCard/styles';
import { AccountAvatar } from './AccountAvatar';
import React, { useEffect, useRef, useState } from 'react';
import { ScrollView } from 'react-native';
import { searchContacts, type Contact } from '@capabilities/contacts/contacts';
import { AccountIdentityCard, SectionedList, StateView } from '@ui/components';
import { AppIcon } from '@ui/components/AppIcon';
import { ListSearchField } from '@ui/components/ListQueryHeader';
import { findReviewValueCollisions } from '@ui/components/ReviewDetails/ReviewDetails';
import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../locale';
import { SettingsSubpage } from '../settings/SettingsSubpage';
import { ContactEditor, type ContactEditorHandle } from './ContactEditor';
import type { ContactBook, ContactScanner } from './contactBook';
import { groupContactsByInitial } from './contactSections';
import { createStyles } from './styles';
import { useContactList } from './useContactList';

type Selection = { kind: 'add' } | { kind: 'contact'; contact: Contact };
export function AddressBookScreen({
  book,
  onBack,
  active = true,
  scanner,
  addScanner = scanner,
  initialAdd = false,
}: Readonly<{ book: ContactBook; onBack(): void; active?: boolean; scanner?: ContactScanner;
  addScanner?: ContactScanner; initialAdd?: boolean }>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const [query, setQuery] = useState('');
  const [selection, setSelection] = useState<Selection | undefined>(initialAdd ? { kind: 'add' } : undefined);
  const initialSelection = useRef(selection);
  const selectionRef = useRef<Selection | undefined>(selection);
  const editor = useRef<ContactEditorHandle>(null);
  const live = useRef(true);
  const activeRef = useRef(active);
  activeRef.current = active;
  useEffect(() => {
    live.current = true;
    selectionRef.current = initialSelection.current;
    return () => {
      live.current = false;
      selectionRef.current = undefined;
    };
  }, []);
  const choose = (value: Selection) => {
    if (live.current && activeRef.current) {
      selectionRef.current = value;
      setSelection(value);
    }
  };
  const [, retry] = useState(0);
  const { contacts, failed } = useContactList(book);
  const matches = searchContacts(contacts, query);
  const sections = groupContactsByInitial(matches);
  const collisions = findReviewValueCollisions(matches.map(contact => contact.address));
  const close = () => {
    selectionRef.current = undefined;
    setSelection(undefined);
  };
  useEffect(() => {
    if (!active) close();
  }, [active]);
  const selected =
    selection?.kind === 'contact' ? contacts.find(contact => contact.id === selection.contact.id) : undefined;
  return (
    <SettingsSubpage
      title={t(selection?.kind === 'add' ? 'contacts.add' : selection?.kind === 'contact' ? 'contacts.edit' : 'settings.addressBook')}
      onBack={selection ? close : onBack}
      scrollable={false}
      action={selection ? (selected ? {
        label: t('contacts.share'),
        icon: <AppIcon name="share" size={20} />,
        onPress: () => { void editor.current?.share(); },
      } : undefined) : {
        label: t('contacts.add'),
        icon: <AppIcon name="plus" size={20} />,
        onPress: () => choose({ kind: 'add' }),
      }}
    >
      {selection ? (
        <>
          {selection.kind === 'contact' && !selected ? (
            <StateView
              kind="error"
              title={t('contacts.error.missing')}
              message={t('contacts.error.missing')}
              actionLabel={t('common.back')}
              onAction={close}
            />
          ) : (
            <ScrollView
              style={styles.pageScroll}
              contentContainerStyle={styles.pageScrollContent}
              keyboardShouldPersistTaps="handled"
              automaticallyAdjustKeyboardInsets
              showsVerticalScrollIndicator={false}
            >
              <ContactEditor
                key={selected?.id ?? 'new'}
                book={book}
                scanner={selection.kind === 'add' ? addScanner : scanner}
                initial={selected}
                id={selected?.id}
                onClose={close}
                isCurrent={() => live.current && activeRef.current && selectionRef.current === selection}
                presentation="settings-page"
                shareRef={editor}
              />
            </ScrollView>
          )}
        </>
      ) : (
        <SectionedList
          sections={failed ? [] : sections}
          header={
            <ListSearchField
              label={t('contacts.search')}
              value={query}
              onChangeText={setQuery}
            />
          }
          empty={
            failed ? (
              <StateView
                kind="error"
                title={t('contacts.error.storage')}
                message={t('contacts.error.storage')}
                actionLabel={t('activity.retry')}
                onAction={() => retry(value => value + 1)}
              />
            ) : (
              <StateView
                kind="empty"
                title={t('contacts.empty')}
                message={t(query ? 'contacts.noMatches' : 'contacts.emptyDetail')}
              />
            )
          }
          keyExtractor={contact => contact.id}
          renderItem={contact => (
            <AccountIdentityCard
              avatar={<AccountAvatar address={contact.address} active={active} size={compactAccountAvatarSize} />}
              address={contact.address}
              name={contact.name}
              label={t('contacts.local')}
              presentation="selectable"
              appearance="contacts"
              fullAddress={collisions.has(contact.address)}
              secondary={t('contacts.source.contact')}
              memoText={contact.memo ? `${t(`send.memo.type.${contact.memo.type}`)}: ${contact.memo.value}` : undefined}
              onPress={() => choose({ kind: 'contact', contact })}
            />
          )}
        />
      )}
    </SettingsSubpage>
  );
}
