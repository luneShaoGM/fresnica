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
  presentation = 'card',
  appearance,
  secondary,
  avatar,
  trailing,
  memoText,
  fullAddress,
  onPress,
}: Readonly<{
  address: string;
  name: string;
  label: string;
  presentation?: 'card' | 'compact' | 'compact-card' | 'selectable';
  appearance?: 'contacts';
  secondary?: string;
  avatar?: React.ReactNode;
  trailing?: React.ReactNode;
  memoText?: string;
  fullAddress?: boolean;
  onPress?: () => void;
}>) {
  const styles = useThemedStyles(createStyles);
  if (presentation === 'compact') {
    return (
      <View style={styles.compact}>
        {avatar ?? <AccountAvatarImage seed={address} />}
        <View style={[styles.identity, styles.compactIdentity]}>
          <Text numberOfLines={1} ellipsizeMode="middle" accessibilityLabel={name.trim() ? undefined : address} style={styles.name}>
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
    return (
      <View style={styles.card}>
        {avatar ?? <AccountAvatarImage seed={address} />}
        <View style={styles.identity}>
          <Text numberOfLines={2} accessibilityLabel={name.trim() ? undefined : address} style={styles.name}>
            {name.trim() || formatPublicAddress(address)}
          </Text>
          {name.trim() ? (
            <Text accessibilityLabel={address} style={styles.address}>
              {formatPublicAddress(address)}
            </Text>
          ) : null}
        </View>
        <View style={styles.compactRole}>
          <Text style={[styles.label, styles.roleText]}>{label}</Text>
          {secondary ? <Text style={[styles.label, styles.roleText]}>{secondary}</Text> : null}
        </View>
        {trailing}
      </View>
    );
  }
  if (presentation === 'selectable') {
    const contact = appearance === 'contacts';
    const rowStyle = contact ? [styles.selectable, styles.contact] : styles.selectable;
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
          accessibilityRole="button"
          accessibilityLabel={[name.trim() || address, address, memoText, contact ? secondary : undefined].filter(Boolean).join(', ')}
          onPress={onPress}
          style={({ pressed }) => [rowStyle, pressed ? styles.pressed : undefined]}
        >
          {content}
        </Pressable>
      );
    }
    return <View style={rowStyle}>{content}</View>;
  }
  return (
    <View style={styles.card}>
      {avatar ?? <AccountAvatarImage seed={address} />}
      <View style={styles.identity}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.name}>{name.trim() || address}</Text>
        {secondary ? <Text style={styles.label}>{secondary}</Text> : null}
        <Text accessibilityLabel={address} selectable style={styles.address}>
          {formatPublicAddress(address)}
        </Text>
      </View>
      {trailing}
    </View>
  );
}
