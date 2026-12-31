import { compactAccountAvatarSize } from '@ui/components/AccountIdentityCard/styles';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AppState, Pressable, Text, View } from 'react-native';
import type { AccountRecord } from '@capabilities/account/types';
import { AccountIdentityCard } from '@ui/components';
import { ListSearchField } from '@ui/components/ListQueryHeader';
import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../locale';
import { AccountAvatar } from '../contacts/AccountAvatar';
import { SendPartyPickerSheet } from '../contacts/SendPartyPickerSheet';
import { createSendFormStyles } from './styles';
import { SendPayerCard } from './SendPayerCard';

export function SendPayerPicker({ label, value, account, options, collisions, disabled, onValueChange }: Readonly<{
  label: string;
  value: string;
  account: Pick<AccountRecord, 'label' | 'address'>;
  collisions: ReadonlySet<string>;
  options: readonly AccountRecord[];
  disabled: boolean;
  onValueChange(id: string): void;
}>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createSendFormStyles);
  const [expanded, setExpanded] = useState(false);
  const [query, setQuery] = useState('');
  const generation = useRef(0);
  const open = useRef(false);
  const latest = useRef({ value, options, disabled, onValueChange });
  latest.current = { value, options, disabled, onValueChange };
  const epoch = generation.current;
  const retire = useCallback(() => {
    generation.current += 1;
    open.current = false;
  }, []);
  const close = useCallback(() => {
    retire();
    setExpanded(false);
    setQuery('');
  }, [retire]);
  // Dismiss on payer/availability changes, not on a new render of the callback.
  useEffect(() => { close(); }, [disabled, value, close]);
  useLayoutEffect(() => {
    const subscription = AppState.addEventListener('change', next => { if (next !== 'active') close(); });
    return () => { retire(); subscription.remove(); };
  }, [close, retire]);
  const normalized = query.trim().toLowerCase();
  const matches = options.filter(option =>
    !normalized || [option.label, option.address].some(field => field?.toLowerCase().includes(normalized)),
  );
  const choose = (id: string) => {
    const current = latest.current;
    if (!open.current || generation.current !== epoch || current.disabled || current.value !== value ||
      !current.options.some(account => account.id === id) ||
      (AppState.currentState != null && AppState.currentState !== 'active')) return;
    close();
    if (id !== current.value) current.onValueChange(id);
  };
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[label, account.label, account.address].filter(Boolean).join(', ')}
        accessibilityState={{ disabled, expanded }}
        disabled={disabled}
        onPress={() => {
          if (latest.current.disabled || open.current || (AppState.currentState != null && AppState.currentState !== 'active')) return;
          generation.current += 1;
          open.current = true;
          setExpanded(true);
        }}
        style={disabled ? styles.payerPickerDisabled : undefined}
      >
        <SendPayerCard name={account.label} address={account.address} active={!disabled}
          fullAddress={collisions.has(account.address)} canChoose />
      </Pressable>
      {expanded && !disabled ? (
        <SendPartyPickerSheet title={label} onClose={close}
          header={<ListSearchField label={t('send.payers.search')} value={query} onChangeText={setQuery} />}>
          <View>
            {matches.map(account => (
              <AccountIdentityCard key={account.id} avatar={<AccountAvatar address={account.address} size={compactAccountAvatarSize} />}
                address={account.address} name={account.label} label={label} presentation="selectable" appearance="recipient"
                fullAddress={collisions.has(account.address)} selected={account.id === value} onPress={() => choose(account.id)} />
            ))}
            {!matches.length ? <Text style={styles.payerPickerAddress}>{t('send.payers.empty')}</Text> : null}
          </View>
        </SendPartyPickerSheet>
      ) : null}
    </>
  );
}
