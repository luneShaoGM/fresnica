import { lockFrostSurface } from '@ui/components/Screen/lockFrostSurface';
import { SessionControlsContext } from '../security/sessionControls';
import React from 'react';
import { View } from 'react-native';

import { Card, ListRow, PrimaryTabHeader, primaryTabScreenProps, Screen } from '@ui/components';
import { AppIcon, type AppIconName } from '@ui/components/AppIcon';
import { NativeScreen } from '@ui/components/NativeScreen';

import { useLocalization } from '../../locale';
import { useThemedStyles } from '../../ui/theme';

import { createStyles } from './SettingsHomeScreen.styles';

type Props = Readonly<{
  accountCount: number;
  onOpenAccounts: () => void;
  onOpenAddressBook: () => void;
  onOpenSecurity: () => void;
  onOpenPrivacy: () => void;
  onOpenGeneral: () => void;
  onOpenAdvanced: () => void;
  onOpenConnectedDapps: () => void;
  onOpenAbout: () => void;
  onOpenSupport: () => void;
  onOpenTerms: () => void;
}>;

export function SettingsHomeScreen({
  accountCount,
  onOpenAccounts,
  onOpenAddressBook,
  onOpenSecurity,
  onOpenPrivacy,
  onOpenGeneral,
  onOpenAdvanced,
  onOpenConnectedDapps,
  onOpenAbout,
  onOpenSupport,
  onOpenTerms,
}: Props) {
  const { t, tPlural } = useLocalization();
  const styles = useThemedStyles(createStyles);

  return (
    <Screen {...primaryTabScreenProps} nativeID={lockFrostSurface['settings-home']}>
      <PrimaryTabHeader title={t('settings.title')} />
      <NativeScreen padded={false} scroll>
        <View style={styles.content}>
          <Card inset={false} style={styles.group}>
            <ListRow appearance="settings"
              navigation
              onPress={onOpenAccounts} leading={<SettingsIcon name="wallet" />}
              subtitle={tPlural('settings.accountCount', accountCount)}
              title={t('settings.accounts')}
            />
            <ListRow appearance="settings" navigation last onPress={onOpenAddressBook} leading={<SettingsIcon name="bookUser" />} title={t('settings.addressBook')} />
          </Card>

          <Card inset={false} style={styles.group}>
            <ListRow appearance="settings" navigation onPress={onOpenGeneral} leading={<SettingsIcon name="settings" />} subtitle={t('settings.generalDetail')} title={t('settings.general')} />
            <ListRow appearance="settings" navigation last onPress={onOpenAdvanced} leading={<SettingsIcon name="slidersVertical" />} subtitle={t('settings.advancedDetail')} title={t('settings.advanced')} />
          </Card>

          <Card inset={false} style={styles.group}>
            <SessionControlsContext.Consumer>
              {session => (session?.canLock ? <ListRow appearance="settings" onPress={session.lock} leading={<SettingsIcon name="lock" />} title={t('session.lockNow')} /> : null)}
            </SessionControlsContext.Consumer>
            <ListRow appearance="settings" navigation onPress={onOpenSecurity} leading={<SettingsIcon name="shieldCheck" />} title={t('settings.security')} />
            <ListRow appearance="settings" navigation onPress={onOpenPrivacy} leading={<SettingsIcon name="eyeOff" />} title={t('settings.privacy')} />
            <ListRow appearance="settings"
              navigation
              last onPress={onOpenConnectedDapps} leading={<SettingsIcon name="link" />}
              title={t('settings.connectedDapps')}
            />
          </Card>

          <Card inset={false} style={styles.group}>
            <ListRow appearance="settings" navigation onPress={onOpenSupport} leading={<SettingsIcon name="circleHelp" />} title={t('settings.support')} />
            <ListRow appearance="settings" navigation onPress={onOpenTerms} leading={<SettingsIcon name="fileText" />} title={t('settings.terms')} />
            <ListRow appearance="settings" navigation last onPress={onOpenAbout} leading={<SettingsIcon name="info" />} title={t('settings.about')} />
          </Card>
        </View>
      </NativeScreen>
    </Screen>
  );
}


function SettingsIcon({ name }: Readonly<{ name: AppIconName }>) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.icon}>
      <AppIcon name={name} size={18} color={styles.iconColor.color} />
    </View>
  );
}
