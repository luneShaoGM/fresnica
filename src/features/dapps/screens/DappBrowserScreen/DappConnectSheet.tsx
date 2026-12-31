import { compactAccountAvatarSize } from '@ui/components/AccountIdentityCard/styles';
import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { BottomSheet } from '@ui/components';
import type { DappCatalogEntry } from '@capabilities/dapp-catalog/catalog';
import type { DappPublicMediaPort } from '@capabilities/dapp-catalog/dappPublicMedia';
import { AccountAvatar } from '@features/contacts/AccountAvatar';
import { AccountIdentity } from '@ui/components/AccountIdentityCard/AccountIdentity';
import { useThemedStyles } from '@ui/theme';

import { useLocalization } from '../../../../locale';
import { DappApprovalIntro } from '../../DappApprovalIntro';
import { createDappApprovalStyles } from '../../dappApprovalStyles';
import { createConnectSheetStyles } from './connectStyles';

type Props = Readonly<{
  visible: boolean;
  origin: string;
  address: string;
  accountName: string;
  catalogEntry?: DappCatalogEntry;
  catalogMedia?: DappPublicMediaPort;
  networkLabel: string;
  onAllowOnce: () => void;
  onAllowAlways: () => void;
  onReject: () => void;
}>;

export function DappConnectSheet({
  visible,
  origin,
  address,
  accountName,
  catalogEntry,
  catalogMedia,
  networkLabel,
  onAllowOnce,
  onAllowAlways,
  onReject,
}: Props): React.JSX.Element {
  const { t } = useLocalization();
  const styles = useThemedStyles(createConnectSheetStyles);
  const approval = useThemedStyles(createDappApprovalStyles);

  return (
    <BottomSheet variant="content" title={t('dapps.permission.connectTitle')} closeLabel={t('dapps.permission.reject')}
      onClose={onReject} visible={visible}>
      <ScrollView style={approval.scroll} contentContainerStyle={approval.content} keyboardShouldPersistTaps="handled">
        <DappApprovalIntro origin={origin} entry={catalogEntry} media={catalogMedia}
          notice={t('dapps.permission.connectMessage')} />
        <View style={styles.connectAccountCard}>
          <View style={styles.connectAccount}>
            <AccountIdentity
              address={address}
              name={accountName}
              avatar={<AccountAvatar address={address} active={false} size={compactAccountAvatarSize} />}
              addressContent={style => <Text selectable style={style}>{address}</Text>}
            />
          </View>
          <View style={styles.connectNetwork}>
            <Text style={styles.cardLabel}>{t('dapps.permission.network')}</Text>
            <Text style={styles.cardValue}>{networkLabel}</Text>
          </View>
        </View>
        <Text style={styles.connectManageHint}>{t('dapps.permission.manageHint')}</Text>
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" onPress={onAllowOnce} style={[styles.action, styles.allowOnce]}>
            <Text style={[styles.actionText, styles.allowOnceText]}>{t('dapps.permission.allowOnce')}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={onAllowAlways} style={styles.action}>
            <Text style={styles.actionText}>{t('dapps.permission.allowAlways')}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </BottomSheet>
  );
}
