import React, { useCallback, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { DEFAULT_NEW_MNEMONIC_OPTION, type NewMnemonicOption } from '@capabilities/account/newMnemonicLength';
import { Screen } from '@ui/components';
import { CenteredPageHeader, headerRefreshAction } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import type { PassphraseInputHandle } from '@ui/components/PassphraseInput';
import { PassphrasePrompt } from '@ui/components/PassphrasePrompt/PassphrasePrompt';
import { useReviewAuthorization } from '@ui/components/PassphrasePrompt/useReviewAuthorization';
import { useThemedStyles, type AppTheme } from '@ui/theme';

import { useLocalization } from '../../locale';
import { MnemonicBackupVerification, type MnemonicBackupVerificationHandle } from './MnemonicBackupVerification';
import { MnemonicLanguageField, MnemonicWordCountField } from './MnemonicWordCountField';

export function DraftMnemonicBackup({
  appearance,
  loading = false,
  disabled,
  readPhrase,
  onRefresh,
  onSave,
  canSaveForLater = false,
  onBack,
  footer,
}: Readonly<{
  appearance?: 'account';
  loading?: boolean;
  disabled: boolean;
  readPhrase: (option: NewMnemonicOption) => string | undefined;
  onRefresh: (option: NewMnemonicOption, appPassphrase: string) => Promise<boolean>;
  onSave: (option: NewMnemonicOption, later: boolean) => Promise<boolean>;
  canSaveForLater?: boolean;
  onBack: () => void;
  footer?: React.ReactNode;
}>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const [{ option, renderedRevision }, setSelection] = useState({ option: DEFAULT_NEW_MNEMONIC_OPTION, renderedRevision: 0 });
  const selected = useRef(option);
  const revision = useRef(0);
  const verifier = useRef<MnemonicBackupVerificationHandle>(null);
  const passphrase = useRef<PassphraseInputHandle>(null);
  const [present, setPresent] = useState(false);
  const [failed, setFailed] = useState(false);
  const [showingPhrase, setShowingPhrase] = useState(true);
  const phrasePhase = useRef(true);
  const onPhrasePhaseChange = useCallback((showPhrase: boolean) => {
    phrasePhase.current = showPhrase;
    setShowingPhrase(showPhrase);
  }, []);
  const { ticket, open, clear, owns } = useReviewAuthorization(passphrase, setPresent);
  const locked = loading || disabled || ticket !== undefined;

  const attachVerifier = useCallback((handle: MnemonicBackupVerificationHandle | null) => {
    const attached = verifier.current !== null;
    verifier.current = handle;
    const phrase = handle && !attached ? readPhrase(selected.current) : undefined;
    if (handle && phrase) handle.load(phrase);
  }, [readPhrase]);

  function display(value: NewMnemonicOption) {
    const phrase = readPhrase(value);
    if (!phrase) return;
    revision.current += 1;
    selected.current = value;
    setSelection({ option: value, renderedRevision: revision.current });
    verifier.current?.load(phrase);
  }

  async function refresh() {
    if (disabled || !owns(ticket) || revision.current !== renderedRevision) return;
    const entered = passphrase.current?.consume();
    if (!entered) return;
    setPresent(false);
    setFailed(false);
    if (await onRefresh(option, entered)) {
      if (!owns(ticket)) return;
      clear();
      display(option);
    } else if (owns(ticket)) {
      setFailed(true);
    }
  }

  async function save(later: boolean) {
    if (locked || revision.current !== renderedRevision || selected.current !== option) return;
    const saved = await onSave(option, later);
    if (!saved && !later && revision.current === renderedRevision) display(option);
  }

  return (
    <Screen scrollable={false} contentInset="none">
      <CenteredPageHeader
        compact
        title={t('accounts.add.backup.title')}
        backLabel={t('common.back')}
        onBack={onBack}
        backDisabled={locked}
        action={showingPhrase ? headerRefreshAction({
          label: t('accounts.backup.refresh'),
          disabled: locked,
          onPress: () => { if (!locked && phrasePhase.current) { setFailed(false); open(); } },
        }) : undefined}
      />
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
      >
        <MnemonicBackupVerification
          key={loading ? 'generating' : 'backup'}
          appearance={appearance}
          ref={attachVerifier}
          disabled={locked}
          loadingWordCount={loading ? Number(option.count) : undefined}
          largeWordGlyphs={option.language !== 'english'}
          beforePhrase={
            <View style={styles.toolbar}>
              <Text style={styles.toolbarLabel}>{t('accounts.add.import.mnemonic')}</Text>
              <View style={styles.controls}>
                <MnemonicLanguageField
                  value={option.language}
                  disabled={locked}
                  onValueChange={language => {
                    if (!locked && phrasePhase.current && language !== selected.current.language)
                      display({ ...selected.current, language });
                  }}
                />
                <MnemonicWordCountField
                  value={option.count}
                  disabled={locked}
                  onValueChange={count => {
                    if (!locked && phrasePhase.current && count !== selected.current.count)
                      display({ ...selected.current, count });
                  }}
                />
              </View>
            </View>
          }
          onVerified={() => save(false)}
          onVerifyLater={canSaveForLater ? () => save(true) : undefined}
          onPhrasePhaseChange={onPhrasePhaseChange}
        />
        {footer}
      </ScrollView>
      <PassphrasePrompt
        visible={ticket !== undefined}
        description={t('accounts.backup.refreshDescription')}
        confirmLabel={t('accounts.backup.refresh')}
        inputRef={passphrase}
        hasValue={present}
        busy={disabled}
        error={failed ? t('accounts.backup.refreshFailed') : undefined}
        onPresenceChange={setPresent}
        onConfirm={refresh}
        onCancel={clear}
        onExpire={clear}
      />
    </Screen>
  );
}

function createStyles(theme: AppTheme) {
  return StyleSheet.create({
    toolbar: {
      marginHorizontal: theme.spacing.md,
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      justifyContent: 'space-between',
      columnGap: 6,
    },
    toolbarLabel: { ...theme.typography.caption, color: theme.colors.textSecondary, fontWeight: '600' },
    controls: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
    scroll: { flexGrow: 1, paddingTop: 12, paddingBottom: 24 },
  });
}
