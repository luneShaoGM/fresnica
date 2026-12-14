import { lockFrostSurface } from '@ui/components/Screen/lockFrostSurface';
import { SessionControlsContext } from '../security/sessionControls';
import React from 'react';
import { Text, View } from 'react-native';

import { ListRow, Screen } from '@ui/components';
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
    <Screen nativeID={lockFrostSurface['settings-home']} scrollable={false} contentInset="none" safeAreaEdges={['top', 'right', 'left']}>
      <NativeScreen padded={false} scroll>
        <View style={styles.content}>
          <Text style={styles.title}>{t('settings.title')}</Text>

          <SettingsGroup>
            <ListRow
              navigation
              onPress={onOpenAccounts}
              subtitle={tPlural('settings.accountCount', accountCount)}
              title={t('settings.accounts')}
            />
            <ListRow navigation onPress={onOpenAddressBook} title={t('settings.addressBook')} />
          </SettingsGroup>

          <SettingsGroup>
            <ListRow navigation onPress={onOpenGeneral} subtitle={t('settings.generalDetail')} title={t('settings.general')} />
            <ListRow navigation onPress={onOpenAdvanced} subtitle={t('settings.advancedDetail')} title={t('settings.advanced')} />
          </SettingsGroup>

          <SettingsGroup>
            <SessionControlsContext.Consumer>
              {session => (session?.canLock ? <ListRow onPress={session.lock} title={t('session.lockNow')} /> : null)}
            </SessionControlsContext.Consumer>
            <ListRow navigation onPress={onOpenSecurity} title={t('settings.security')} />
            <ListRow navigation onPress={onOpenPrivacy} title={t('settings.privacy')} />
            <ListRow
              navigation
              onPress={onOpenConnectedDapps}
              title={t('settings.connectedDapps')}
              subtitle={t('dapps.connected.summary')}
            />
          </SettingsGroup>

          <SettingsGroup>
            <ListRow navigation onPress={onOpenSupport} title={t('settings.support')} />
            <ListRow navigation onPress={onOpenTerms} title={t('settings.terms')} />
            <ListRow navigation onPress={onOpenAbout} title={t('settings.about')} />
          </SettingsGroup>

          <Text style={styles.footer}>{t('settings.footer')}</Text>
        </View>
      </NativeScreen>
    </Screen>
  );
}

function SettingsGroup({ children }: Readonly<{ children?: React.ReactNode }>) {
  const styles = useThemedStyles(createStyles);
  return <View style={styles.group}>{children}</View>;
}
