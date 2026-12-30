import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, Text, useWindowDimensions, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { CopyAddressButton } from '@features/accounts/CopyAddressButton';
import { BottomSheet } from '@ui/components/BottomSheet';
import { NativeButton } from '@ui/components/NativeButton';
import { useThemedStyles } from '@ui/theme';
import { formatPublicAddress } from '@ui/formatPublicAddress';

import { useLocalization } from '../../locale';
import { createReceiveSheetStyles, receiveSheetMetrics } from './receiveSheetStyles';

type Props = Readonly<{
  address: string;
  accountLabel?: string;
  networkId: string;
  copyPublicText: (text: string) => Promise<void>;
  onShareAddress: () => Promise<void>;
  onClose: () => void;
  renderRequest: (back: () => void) => React.ReactNode;
}>;

export function ReceiveSheet({ address, accountLabel, networkId, copyPublicText, onShareAddress, onClose, renderRequest }: Props) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createReceiveSheetStyles);
  const { width } = useWindowDimensions();
  const qrSize = Math.max(1, Math.min(receiveSheetMetrics.qrSize, width - 2 * receiveSheetMetrics.bodyInset));
  const closing = useRef(false);
  const mounted = useRef(true);
  const submittingShare = useRef(false);
  const [editing, setEditing] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [shareError, setShareError] = useState(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function share() {
    if (!mounted.current || closing.current || submittingShare.current) return;
    submittingShare.current = true;
    setSharing(true);
    setShareError(false);
    try {
      await onShareAddress();
    } catch {
      if (mounted.current && !closing.current) setShareError(true);
    } finally {
      submittingShare.current = false;
      if (mounted.current && !closing.current) setSharing(false);
    }
  }

  const close = () => {
    if (closing.current) return false;
    closing.current = true;
    onClose();
    return true;
  };
  const networkLabel =
    networkId === 'stellar-mainnet' || networkId === 'stellar-testnet'
      ? t(`networkManage.name.${networkId}`)
      : networkId;

  return (
    <BottomSheet
      animateUserClose={!editing}
      variant="content"
      closeLabel={t('common.close')}
      avoidAndroidKeyboard
      keyboardBackFirst={editing}
      onClose={close}
      backAction={editing ? { label: t('common.back'), onPress: () => setEditing(false) } : undefined}
      title={t(editing ? 'request.title' : 'receive.title')}
      visible
    >
      {editing ? renderRequest(() => setEditing(false)) : (
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <View style={styles.identity}>
          <Text style={styles.accountName}>{accountLabel?.trim() || formatPublicAddress(address)}</Text>
          <Text style={styles.network}>{networkLabel}</Text>
        </View>
        <View
          accessible
          accessibilityLabel={t('receive.qr.accessibility', { address })}
          accessibilityRole="image"
          style={styles.qr}
        >
          <QRCode value={address} size={qrSize} quietZone={28} />
        </View>
        <View style={styles.addressCard}>
          <CopyAddressButton
            address={address}
            addressStyle={styles.address}
            appearance="interface-flow"
            numberOfLines={0}
            copyPublicText={async text => {
              if (closing.current) throw new Error('receive-sheet-closed');
              await copyPublicText(text);
            }}
          />
        </View>
        <View style={styles.primaryAction}>
          <NativeButton
            label={t('receive.createRequestLink')}
            appearance="interface-flow"
            onPress={() => {
              if (!closing.current && !submittingShare.current) setEditing(true);
            }}
          />
        </View>
        <NativeButton
          label={t('receive.shareAddress')}
          variant="quiet"
          disabled={sharing}
          onPress={() => void share()}
        />
        {shareError ? (
          <Text accessibilityRole="alert" style={styles.shareError}>{t('receive.shareError')}</Text>
        ) : null}
      </ScrollView>
      )}
    </BottomSheet>
  );
}
