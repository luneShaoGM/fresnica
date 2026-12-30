import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useThemedStyles } from '@ui/theme';
import { formatPublicAddress } from '../../formatPublicAddress';
import { createStyles } from './styles';
import { AppIcon } from '../AppIcon';
import { AccountAvatarImage } from '../AccountAvatarImage';
import { AccountIdentity } from './AccountIdentity';

export function AccountIdentityCard({
  address,
  name,
  label,
  externalLabel = false,
  presentation = 'card',
  appearance,
  secondary,
  avatar,
  trailing,
  memoText,
  fullAddress,
  addressContent,
  embedded = false,
  onPress,
  onLongPress,
  selected,
}: Readonly<{
  address: string;
  name: string;
  label: string;
  externalLabel?: boolean;
  presentation?: 'card' | 'compact' | 'compact-card' | 'selectable' | 'field' | 'inline-field' | 'detail-field';
  appearance?: 'contacts' | 'recipient';
  secondary?: string;
  avatar?: React.ReactNode;
  trailing?: React.ReactNode;
  memoText?: string;
  fullAddress?: boolean;
  addressContent?: React.ReactNode;
  embedded?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  selected?: boolean;
}>) {
  const styles = useThemedStyles(createStyles);
  if (presentation === 'detail-field') {
    return (
      <View style={styles.detailField}>
        <Text style={styles.detailLabel}>{label}</Text>
        <View style={styles.detailValue}>
          {avatar ?? <AccountAvatarImage seed={address} size={28} />}
          <View style={styles.detailIdentity}>
            {name.trim() ? <Text style={styles.detailName}>{name.trim()}</Text> : null}
            {addressContent ?? <Text accessibilityLabel={address} selectable style={name.trim() ? styles.detailAddress : styles.detailName}>{fullAddress ? address : formatPublicAddress(address)}</Text>}
          </View>
        </View>
        {trailing}
      </View>
    );
  }
  if (presentation === 'inline-field') {
    return (
      <View style={[styles.card, styles.fieldCard, styles.inlineField]}>
        {avatar ?? <AccountAvatarImage seed={address} size={32} />}
        <View style={styles.inlineIdentity}>
          {name.trim() ? <Text numberOfLines={1} style={[styles.name, styles.inlineName]}>{name}</Text> : null}
          <Text accessibilityLabel={address} selectable style={styles.address}>
            {fullAddress ? address : formatPublicAddress(address)}
          </Text>
        </View>
        {trailing}
      </View>
    );
  }
  if (presentation === 'compact') {
    return (
      <View style={styles.compact}>
        {avatar ?? <AccountAvatarImage seed={address} />}
        <View style={[styles.identity, styles.compactIdentity]}>
          <Text numberOfLines={fullAddress ? undefined : 1} ellipsizeMode="middle" accessibilityLabel={name.trim() ? undefined : address} style={styles.name}>
            {name.trim() || formatPublicAddress(address)}
          </Text>
          <Text numberOfLines={1} ellipsizeMode="tail" style={styles.label}>
            {secondary ?? label}
          </Text>
        </View>
      </View>
    );
  }
  if (presentation === 'compact-card') {
    const card = (
      <View style={[styles.card, embedded && styles.embeddedCard]}>
        {avatar ?? <AccountAvatarImage seed={address} />}
        <View style={styles.identity}>
          {name.trim() || !addressContent ? <Text numberOfLines={fullAddress ? undefined : 2} accessibilityLabel={name.trim() ? undefined : address} style={styles.name}>
            {name.trim() || (fullAddress ? address : formatPublicAddress(address))}
          </Text> : null}
          {addressContent ?? (name.trim() ? (
            <Text accessibilityLabel={address} style={styles.address}>
              {fullAddress ? address : formatPublicAddress(address)}
            </Text>
          ) : null)}
        </View>
        {!externalLabel ? <View style={styles.compactRole}>
          <Text style={[styles.label, styles.roleText]}>{label}</Text>
          {secondary ? <Text style={[styles.label, styles.roleText]}>{secondary}</Text> : null}
        </View> : null}
        {trailing}
      </View>
    );
    return externalLabel ? <View><Text style={styles.detailLabel}>{label}</Text>{card}</View> : card;
  }
  if (presentation === 'selectable') {
    const contact = appearance === 'contacts';
    const recipient = appearance === 'recipient';
    const rowStyle = contact ? [styles.selectable, styles.contact]
      : recipient ? [styles.selectable, styles.recipient] : styles.selectable;
    const content = contact ? (
      <>
        <AccountIdentity
          name={name.trim() || formatPublicAddress(address)}
          address={address}
          fullAddress={fullAddress}
          avatar={avatar ?? <AccountAvatarImage seed={address} size={38} />}
          nameAccessory={memoText ? <Text numberOfLines={1} style={styles.contactMemo}>{memoText}</Text> : undefined}
        />
        <AppIcon name="chevronRight" size={17} color={styles.address.color} />
      </>
    ) : recipient ? (
      <>
        {avatar ?? <AccountAvatarImage seed={address} size={36} />}
        <View style={[styles.identity, styles.recipientIdentity]}>
          {name.trim() ? <Text numberOfLines={2} style={styles.name}>{name.trim()}</Text> : null}
          <Text
            accessibilityLabel={address}
            style={[styles.address, styles.recipientAddress]}
          >
            {fullAddress ? address : formatPublicAddress(address)}
          </Text>
          {memoText ? <Text style={styles.label}>{memoText}</Text> : null}
        </View>
        {selected ? <AppIcon name="check" size={18} /> : null}
      </>
    ) : (
      <>
        {avatar ?? <AccountAvatarImage seed={address} />}
        <View style={styles.identity}>
          <Text numberOfLines={1} style={styles.name}>{name.trim() || formatPublicAddress(address)}</Text>
          {secondary ? (
            <Text numberOfLines={1} style={styles.label}>
              {secondary}
            </Text>
          ) : null}
          <Text selectable accessibilityLabel={address} numberOfLines={2} style={styles.address}>
            {address}
          </Text>
          {memoText ? <Text numberOfLines={2} style={styles.label}>{memoText}</Text> : null}
        </View>
      </>
    );
    if (onPress) {
      return (
        <Pressable
          accessibilityRole={selected === undefined ? 'button' : 'radio'}
          accessibilityState={selected === undefined ? undefined : { selected, checked: selected }}
          accessibilityLabel={[recipient ? name.trim() : name.trim() || address, address, memoText, contact ? secondary : undefined].filter(Boolean).join(', ')}
          onPress={onPress}
          onLongPress={onLongPress}
          style={({ pressed }) => [rowStyle, pressed ? styles.pressed : undefined]}
        >
          {content}
        </Pressable>
      );
    }
    return <View style={rowStyle}>{content}</View>;
  }
  return (
    <View style={[styles.card, presentation === 'field' && styles.fieldCard]}>
      {avatar ?? <AccountAvatarImage seed={address} />}
      <View style={[styles.identity, presentation === 'field' && styles.recipientIdentity]}>
        {label ? <Text style={styles.label}>{label}</Text> : null}
        <Text style={styles.name}>{name.trim() || address}</Text>
        {secondary ? <Text style={styles.label}>{secondary}</Text> : null}
        <Text accessibilityLabel={address} selectable style={styles.address}>
          {fullAddress ? address : formatPublicAddress(address)}
        </Text>
      </View>
      {trailing}
    </View>
  );
}
