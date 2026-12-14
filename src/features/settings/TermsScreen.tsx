import { lockFrostSurface } from '@ui/components/Screen/lockFrostSurface';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Card, ListRow } from '@ui/components';
import { AppIcon } from '@ui/components/AppIcon';
import { NativeButton } from '@ui/components/NativeButton';

import { useLocalization } from '../../locale';
import { useThemedStyles } from '../../ui/theme';
import type { AppTheme } from '../../ui/theme';

import { SettingsSubpage } from './SettingsSubpage';
import { resolveTermsDocument } from './termsDocument';

// Historical reference only; an approved replacement must set its own version.
export const REFERENCE_AGREEMENT_VERSION = '20260713';

export function TermsScreen({
  onBack,
  supportError = false,
  onRetrySupport,
  approvedDocument,
}: Readonly<{ onBack: () => void; supportError?: boolean; onRetrySupport?: () => void; approvedDocument?: unknown }>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const documentState = resolveTermsDocument(approvedDocument);

  return (
    <SettingsSubpage nativeID={supportError ? undefined : lockFrostSurface.terms} title={t(supportError ? 'settings.support' : 'settings.terms')} onBack={onBack}>
      {supportError ? (
        <View style={styles.empty}>
          <View style={styles.emptyIcon}><AppIcon name="globe" size={28} color={styles.version.color} /></View>
          <Text accessibilityRole="alert" style={styles.emptyTitle}>{t('settings.supportOpenFailed')}</Text>
          <Text style={styles.emptyNote}>fchain.io</Text>
          {onRetrySupport ? (
            <NativeButton appearance="interface-flow" variant="secondary" size="sm"
              label={t('settings.supportOpenWebsite')} icon={<AppIcon name="arrowUpRight" size={16} />}
              onPress={onRetrySupport} />
          ) : null}
        </View>
      ) : documentState.status === 'ready' ? (
        <View style={styles.document}>
          <Card inset={false}>
            <ListRow appearance="settings" last title={t('settings.termsDocumentVersion')} subtitle={documentState.document.version} />
          </Card>
          <Text accessibilityRole="header" style={styles.title}>
            {documentState.document.title}
          </Text>
          {documentState.document.sections.map((section, index) => (
            <Text
              key={index}
              accessibilityRole={section.kind === 'heading' ? 'header' : 'text'}
              style={section.kind === 'heading' ? styles.heading : styles.paragraph}
            >
              {section.text}
            </Text>
          ))}
          <Text style={styles.version}>{t('settings.termsNotAccepted')}</Text>
        </View>
      ) : (
        <View style={styles.empty}>
          <View style={styles.emptyIcon}><AppIcon name="fileText" size={28} color={styles.version.color} /></View>
          <Text accessibilityRole="header" style={styles.emptyTitle}>{t('settings.termsUnavailable')}</Text>
          <Text style={styles.emptyNote}>
            {t(documentState.status === 'invalid' ? 'settings.termsInvalidDocument' : 'settings.termsPendingApproval')}
          </Text>
          <Text style={[styles.version, styles.reference]}>
            {t('settings.termsReferenceVersion')}: {REFERENCE_AGREEMENT_VERSION}
          </Text>
          <Text style={styles.emptyNote}>{t('settings.termsNotAccepted')}</Text>
        </View>
      )}
    </SettingsSubpage>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    document: { paddingTop: 8, gap: 12 },
    empty: { minHeight: 280, gap: 12, paddingHorizontal: 16, paddingVertical: 24, alignItems: 'center', justifyContent: 'center' },
    emptyTitle: { fontSize: 16, lineHeight: 23, fontWeight: '600', color: theme.colors.textPrimary, textAlign: 'center' },
    emptyNote: { fontSize: 13, lineHeight: 20, color: theme.colors.textSecondary, textAlign: 'center' },
    emptyIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: theme.colors.background, alignItems: 'center', justifyContent: 'center' },
    reference: { textAlign: 'center' },
    title: { ...theme.typography.title, color: theme.colors.textPrimary },
    version: { ...theme.typography.caption, color: theme.colors.textSecondary },
    heading: { ...theme.typography.title, color: theme.colors.textPrimary, marginTop: theme.spacing.md },
    paragraph: { ...theme.typography.body, color: theme.colors.textPrimary, lineHeight: 24 },
  });
}
