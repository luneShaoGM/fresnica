import { renderReviewedAccountCard } from '../contacts/ReviewedAccountCard';
import type { ContactBook } from '../contacts/contactBook';
import { bottomSheetContentScrollStyle } from '@ui/components/BottomSheet';
import { Modal } from 'react-native';
import { TransactionReviewSheet } from '@ui/components/TransactionReviewSheet';
import { stripAmountPadding } from '@ui/formatDisplayAmount';
import { TransactionResult } from '@ui/components/TransactionResult/TransactionResult';
import { AppIcon } from '@ui/components/AppIcon';
import { AccountIdentityCard } from '@ui/components/AccountIdentityCard';
import { isWalletBiometricCancellation } from '@capabilities/transaction/walletReviewAuthentication';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import { findReviewValueCollisions, ReviewPublicValue, reviewNetworkLabel } from '@ui/components/ReviewDetails/ReviewDetails';
import type { PassphraseInputHandle } from '@ui/components/PassphraseInput';
import { PassphrasePrompt } from '@ui/components/PassphrasePrompt/PassphrasePrompt';
import { useReviewAuthorization } from '@ui/components/PassphrasePrompt/useReviewAuthorization';
import { NativeButton } from '@ui/components/NativeButton';
import { cachedAssetSubtitles } from '../assets/cachedAssetSubtitles';
import { useTokenIconContext } from '../assets/tokenIconContext';
import { TokenAssetIcon } from '../assets/TokenAssetIcon';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  AppState,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';

import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import type { BalanceProductDependencies } from '@capabilities/balance/BalanceCacheHydration';
import type { AssetCatalogPort } from '@capabilities/trustline/curatedAssetCatalog';
import { Screen } from '@ui/components';

import type { AccountRecord } from '../../capabilities/account/types';
import { loadBalanceSnapshot } from '../../capabilities/balance/loadBalanceSnapshot';
import type { BalanceLine } from '../../capabilities/balance/types';
import type { TrustlineReview } from '../../capabilities/trustline/buildTrustlineReview';
import type { TrustlineAction } from '../../capabilities/trustline/prepareTrustline';
import { useLocalization, type LocalizationRuntime } from '../../locale';
import { ListLoadingPlaceholder } from '@ui/components/ListLoadingPlaceholder/ListLoadingPlaceholder';
import { useAppTheme, useThemedStyles } from '../../ui/theme';
import { projectFeatureError } from '../featureError';
import { AddAssetSheet, type AddAssetSelection } from './AddAssetSheet';
import {
  prepareTrustlineProductReview,
  submitTrustlineProductReview,
  type TrustlineProductDependencies,
  type TrustlineSubmissionResult,
} from './trustlineProductFlow';
import { createManageAssetsStyles } from './styles';

type Translate = LocalizationRuntime['t'];

type LoadState =
  | Readonly<{ kind: 'loading' }>
  | Readonly<{ kind: 'inactive' }>
  | Readonly<{ kind: 'unsupported-account' }>
  | Readonly<{ kind: 'error' }>
  | Readonly<{ kind: 'ready'; trustlines: readonly BalanceLine[] }>;

type FlowState =
  | Readonly<{ kind: 'manage' }>
  | Readonly<{ kind: 'preparing' }>
  | Readonly<{ kind: 'review'; review: TrustlineReview; isCurrent: () => boolean }>
  | Readonly<{ kind: 'result'; result: TrustlineSubmissionResult }>;

type LimitEditorState = Readonly<{
  code: string;
  issuer: string;
  currentLimit?: string;
  value: string;
}>;

type Props = Readonly<{
  account: AccountRecord;
  contacts?: ContactBook;
  dependencies: TrustlineProductDependencies;
  balanceDependencies: BalanceProductDependencies;
  catalog: AssetCatalogPort;
  foreground: boolean;
  selectionRevision: number;
  captureSession: (isCurrentFocusEpoch: () => boolean) => () => boolean;
  invalidationRevision: number;
  addOnly?: boolean;
  requestedAdd?: AddAssetSelection & Readonly<{ action?: 'add' | 'remove' }>;
  onReviewDismiss?: () => void;
  onDone: () => void;
}>;

export function ManageAssetsScreen({
  account,
  contacts,
  dependencies,
  balanceDependencies,
  catalog,
  foreground,
  selectionRevision,
  captureSession,
  invalidationRevision,
  addOnly = false,
  requestedAdd,
  onReviewDismiss,
  onDone,
}: Props) {
  const focused = useIsFocused();
  const isReadOnly = useCallback(() => dependencies.repository.isWatchOnly(account.id), [account.id, dependencies.repository]);
  const readOnly = isReadOnly();
  const { t } = useLocalization();
  const { service: tokenIcons, snapshot: tokenSettings } = useTokenIconContext();
  const theme = useAppTheme();
  const styles = useThemedStyles(createManageAssetsStyles);
  const openedForReviewRef = useRef(requestedAdd !== undefined);
  const [loadState, setLoadState] = useState<LoadState>({ kind: 'loading' });
  const subtitle = cachedAssetSubtitles(
    loadState.kind === 'ready' ? loadState.trustlines.map(line => line.asset) : [],
    asset => tokenSettings.enabled ? tokenIcons?.readDomain(asset) : undefined,
  );
  const [flow, setFlow] = useState<FlowState>(requestedAdd ? { kind: 'preparing' } : { kind: 'manage' });
  const displayedReview = useRef<TrustlineReview | undefined>(undefined);
  displayedReview.current = flow.kind === 'review' ? flow.review : undefined;
  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const [limitEditor, setLimitEditor] = useState<LimitEditorState>();
  const [building, setBuilding] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [passphraseRequired, setPassphraseRequired] = useState(true);
  const [hasPassphrase, setHasPassphrase] = useState(false);
  const [error, setError] = useState<string>();
  const [appActive, setAppActive] = useState(
    AppState.currentState !== 'background' && AppState.currentState !== 'inactive',
  );
  const active = focused && foreground && appActive;
  const currentActive = useRef(active);
  currentActive.current = active;
  const prepareVersion = useRef(0);
  const running = useRef(false);
  const loadVersion = useRef(0);
  const consumedAddRef = useRef<AddAssetSelection | undefined>(undefined);
  const passphraseInput = useRef<PassphraseInputHandle>(null);
  const { ticket, open: openAuthorization, clear: clearAuthorization, owns: ownsAuthorization } = useReviewAuthorization(passphraseInput, setHasPassphrase);

  const retire = useCallback(() => {
    currentActive.current = false;
    prepareVersion.current += 1;
    running.current = false;
    clearAuthorization();
    setPassphraseRequired(true);
    setBuilding(false);
    setSubmitting(false);
    setAddSheetOpen(false);
    setLimitEditor(undefined);
    setError(undefined);
    setFlow(current =>
      current.kind === 'result' ? current : { kind: openedForReviewRef.current ? 'preparing' : 'manage' },
    );
  }, [clearAuthorization]);

  // Retire synchronously on navigation blur, before a render can catch up.
  // Refocusing must not revive the review or a delayed Slide callback.
  useFocusEffect(useCallback(() => () => retire(), [retire]));
  useEffect(() => {
    retire();
    currentActive.current = active;
    return () => retire();
  }, [
    active,
    account.id,
    account.address,
    account.networkId,
    account.identityKind,
    account.hidden,
    dependencies.network.id,
    dependencies.network.networkPassphrase,
    selectionRevision,
    readOnly,
    retire,
  ]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', next => {
      const review = displayedReview.current;
      if (next === 'inactive' && review && dependencies.walletAuthentication?.isBiometricSigning(review)) return;
      if (next !== 'active') retire();
      setAppActive(next === 'active');
    });
    return () => subscription.remove();
  }, [dependencies.walletAuthentication, retire]);

  const loadTrustlines = useCallback(() => {
    const version = loadVersion.current + 1;
    loadVersion.current = version;
    setLoadState({ kind: 'loading' });

    void loadBalanceSnapshot({ gateway: dependencies.gateway, networkId: dependencies.network.id }, account)
      .then(snapshot => {
        if (loadVersion.current !== version) {
          return;
        }
        if (snapshot.status === 'inactive') {
          setLoadState({ kind: 'inactive' });
          return;
        }
        if (snapshot.status === 'unsupported-account') {
          setLoadState({ kind: 'unsupported-account' });
          return;
        }

        setLoadState({
          kind: 'ready',
          trustlines: snapshot.balances.filter(line => line.asset.kind === 'credit'),
        });
      })
      .catch(() => {
        if (loadVersion.current === version) {
          setLoadState({ kind: 'error' });
          AccessibilityInfo.announceForAccessibility(t('trustlines.load.errorAnnouncement'));
        }
      });
  }, [account, dependencies.gateway, dependencies.network.id, t]);

  useEffect(() => {
    if (!addOnly) loadTrustlines();

    return () => {
      loadVersion.current += 1;
    };
  }, [addOnly, loadTrustlines]);

  const prepare = useCallback(
    async (action: TrustlineAction, code: string, issuer: string, limit?: string, fromAddSheet = false) => {
      if (!currentActive.current || running.current || isReadOnly()) return;
      const version = ++prepareVersion.current;
      const routeIsCurrent = captureSession(() => currentActive.current && version === prepareVersion.current);
      const isCurrent = () => routeIsCurrent() && !isReadOnly();
      if (!isCurrent()) return;
      running.current = true;
      if (action === 'add' && !fromAddSheet) setFlow({ kind: 'preparing' });
      setBuilding(true);
      setError(undefined);
      try {
        const review = await prepareTrustlineProductReview(dependencies, account, {
          action,
          asset: { code, issuer },
          ...(limit === undefined ? {} : { limit }),
        });
        if (!isCurrent()) return;
        clearAuthorization();
        dependencies.walletAuthentication?.prepare(review, account.id);
        setPassphraseRequired(!dependencies.walletAuthentication?.offered(review));
        setFlow({ kind: 'review', review, isCurrent });
      } catch (caught) {
        if (!isCurrent()) return;
        const message = readableError(caught, t);
        setError(message);
        if (!openedForReviewRef.current) setFlow({ kind: 'manage' });
        AccessibilityInfo.announceForAccessibility(message);
      } finally {
        if (version === prepareVersion.current) {
          running.current = false;
          setBuilding(false);
        }
      }
    },
    [account, captureSession, clearAuthorization, dependencies, isReadOnly, t],
  );

  useEffect(() => {
    if (!active || readOnly || !requestedAdd || consumedAddRef.current === requestedAdd) return;
    consumedAddRef.current = requestedAdd;
    void prepare(requestedAdd.action ?? 'add', requestedAdd.code, requestedAdd.issuer);
  }, [active, prepare, readOnly, requestedAdd]);

  const submit = useCallback(async (authorization?: symbol) => {
    if (isReadOnly() || !currentActive.current || running.current || flow.kind !== 'review' || !flow.isCurrent()) {
      return;
    }

    if (passphraseRequired && !ownsAuthorization(authorization)) return;
    if (flow.review.expiresAtUnixSeconds !== undefined && Date.now() >= flow.review.expiresAtUnixSeconds * 1000) {
      clearAuthorization();
      setError(t('trustlines.error.reviewExpired'));
      return;
    }
    const passphrase = passphraseRequired ? passphraseInput.current?.consume() : undefined;
    if (passphraseRequired && !passphrase) return;
    if (passphraseRequired) {
      passphraseInput.current?.clear();
      setHasPassphrase(false);
    }

    const version = prepareVersion.current;
    running.current = true;
    setSubmitting(true);
    setError(undefined);
    try {
      const result = await submitTrustlineProductReview(
        dependencies,
        account,
        flow.review,
        systemAuthReason(flow.review, t),
        passphrase,
        flow.isCurrent,
      );
      if (!flow.isCurrent()) return;
      if (result.status === 'passphrase-required') {
        setPassphraseRequired(true);
        openAuthorization();
        AccessibilityInfo.announceForAccessibility(t('trustlines.authorization.passphraseRequired'));
        return;
      }
      // A completed review cannot be replayed by another delayed gesture.
      prepareVersion.current += 1;
      running.current = false;
      setSubmitting(false);
      clearAuthorization();
      setFlow({ kind: 'result', result });
    } catch (caught) {
      if (!flow.isCurrent()) return;
      if (!passphraseRequired) {
        clearAuthorization();
        setFlow({ kind: 'manage' });
        if (isWalletBiometricCancellation(caught)) return;
      }
      const message = readableError(caught, t);
      setError(message);
      AccessibilityInfo.announceForAccessibility(message);
    } finally {
      if (version === prepareVersion.current) {
        running.current = false;
        setSubmitting(false);
      }
    }
  }, [account, clearAuthorization, dependencies, flow, isReadOnly, openAuthorization, ownsAuthorization, passphraseRequired, t]);

  const leaveReview = () => {
    prepareVersion.current += 1;
    running.current = false;
    setBuilding(false);
    clearAuthorization();
    setPassphraseRequired(true);
    setError(undefined);
    if (openedForReviewRef.current) {
      (onReviewDismiss ?? onDone)();
      return;
    }
    setFlow({ kind: 'manage' });
  };

  if (readOnly && openedForReviewRef.current && flow.kind !== 'result') {
    return (
      <MessageScreen
        backLabel={t('common.back')}
        headerTitle={t('trustlines.title')}
        message={t('trustlines.readOnly')}
        onBack={leaveReview}
        title={t('accounts.access.readOnly')}
      />
    );
  }

  if (!readOnly && flow.kind === 'preparing') {
    return (
      <MessageScreen
        backLabel={t('common.back')}
        actionLabel={!building && requestedAdd ? t('trustlines.retry') : undefined}
        onAction={
          !building && requestedAdd
            ? () => void prepare(requestedAdd.action ?? 'add', requestedAdd.code, requestedAdd.issuer)
            : undefined
        }
        headerTitle={t('trustlines.review.title')}
        loading={building}
        message={
          error ??
          t(!building && consumedAddRef.current ? 'trustlines.error.reviewExpired' : 'trustlines.review.preparing')
        }
        onBack={leaveReview}
        title={error ? t('trustlines.error.generic') : t('trustlines.review.title')}
      />
    );
  }

  const renderReview = () => {
    if (readOnly || flow.kind !== 'review') return null;
    const review = flow.review;
    const collisions = findReviewValueCollisions([review.source, review.asset.issuer]);
    const accountCard = renderReviewedAccountCard({
      book: contacts, account, address: review.source, networkId: review.networkId,
      label: t('trustlines.review.source'), active: active && !submitting,
      forceFullAddress: collisions.has(review.source),
    });
    const cancelPrompt = () => {
      if (!ownsAuthorization(ticket) || running.current) return;
      clearAuthorization();
      setError(undefined);
    };
    const prompt = (
      <PassphrasePrompt
        embedded
        visible={ticket !== undefined}
        active={active}
        busy={submitting}
        confirmLabel={t('passphrase.prompt.sign')}
        inputRef={passphraseInput}
        hasValue={hasPassphrase}
        error={error}
        expiresAtUnixMs={review.expiresAtUnixSeconds === undefined ? undefined : review.expiresAtUnixSeconds * 1000}
        onPresenceChange={value => {
                if (ownsAuthorization(ticket)) setHasPassphrase(value);
              }}
        onConfirm={() => void submit(ticket)}
        onCancel={cancelPrompt}
        onExpire={() => {
          if (!ownsAuthorization(ticket) || running.current) return;
          clearAuthorization();
          setError(t('trustlines.error.reviewExpired'));
        }}
      />
    );
    const reviewSheet = (
      <TransactionReviewSheet
        busy={submitting}
        authorizing={ticket !== undefined}
        closeLabel={t('common.close')}
        onClose={() => {
          if (running.current || displayedReview.current !== review) return;
          if (ticket !== undefined) cancelPrompt();
          else leaveReview();
        }}
      >
        {ticket !== undefined ? (
          <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
            {prompt}
          </ScrollView>
        ) : (
          <>
            {prompt}
            <ScrollView
              style={bottomSheetContentScrollStyle}
              contentContainerStyle={styles.reviewContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.reviewHero}>
                <View style={styles.assetHeroIcon}>
                  <TokenAssetIcon asset={{ kind: 'credit', code: review.asset.code, issuer: review.asset.issuer }} />
                </View>
                <Text style={styles.reviewAction}>{reviewActionLabel(review.operation, t)}</Text>
                <Text style={styles.reviewAsset}>{review.asset.code}</Text>
                <ReviewPublicValue value={review.asset.issuer} style={styles.reviewIssuer} forceFull={collisions.has(review.asset.issuer)} />
              </View>

              {accountCard}
              <View style={styles.rows}>
                {!accountCard ? <ReviewRow label={t('trustlines.review.source')} value={review.source} publicIdentity forceFull={collisions.has(review.source)} /> : null}
                <ReviewRow label={t('review.network')} value={reviewNetworkLabel(review.networkId)} />
                <ReviewRow
                  label={t('trustlines.review.resultingLimit')}
                  value={stripAmountPadding(review.limit ?? t('trustlines.review.removeLimit'))}
                />
                <ReviewRow
                  label={t('trustlines.review.fee')}
                  value={t('trustlines.review.feeValue', { fee: review.fee })}
                />
                {review.expectedAuthorization ? (
                  <ReviewRow
                    label={t('trustlines.review.expectedAuthorization')}
                    value={authorizationLabel(review.expectedAuthorization, t)}
                  />
                ) : null}
                {review.expectedClawbackEnabled === undefined ? null : (
                  <ReviewRow
                    label={t('trustlines.review.expectedClawback')}
                    value={t(review.expectedClawbackEnabled ? 'trustlines.state.enabled' : 'trustlines.state.disabled')}
                  />
                )}
              </View>

              {error && ticket === undefined ? <Text style={styles.error}>{error}</Text> : null}
            </ScrollView>
            <View style={styles.bottomBar}>
              <NativeButton
                disabled={submitting || !active || ticket !== undefined}
                label={reviewActionLabel(review.operation, t)}
                loading={submitting}
                loadingLabel={t('passphrase.review.submitting')}
                onPress={() => {
                  if (isReadOnly() || !currentActive.current || running.current || !flow.isCurrent()) return;
                  if (review.expiresAtUnixSeconds !== undefined && Date.now() >= review.expiresAtUnixSeconds * 1000) {
                    setError(t('trustlines.error.reviewExpired'));
                    return;
                  }
                  setError(undefined);
                  if (passphraseRequired) openAuthorization();
                  else void submit();
                }}
              />
            </View>
          </>
        )}
      </TransactionReviewSheet>
    );
    return reviewSheet;
  };
  const reviewSheet = renderReview();
  if (flow.kind === 'result') {
    const result = (
      <Screen scrollable={false} contentInset="none">
        <CenteredPageHeader title={t('send.result.pageTitle')} backLabel={t('common.back')} onBack={onDone} />
        <TransactionResult
          layout="inline-status"
          tone={flow.result.status === 'submitted' ? 'success' : flow.result.status === 'uncertain' ? 'unverified' : 'failed'}
          title={resultTitle(flow.result, t)}
          subtitle={resultDescription(flow.result, t)}
          details={[]}
          actions={[]}
          primaryAction={{ label: t('trustlines.result.done'), onPress: onDone }}
        />
      </Screen>
    );
    return addOnly ? <Modal visible onRequestClose={onDone}>{result}</Modal> : result;
  }

  const addSheet = !readOnly && (addOnly || addSheetOpen) && active ? (
        <AddAssetSheet
          account={account}
          balanceDependencies={balanceDependencies}
          catalog={catalog}
          active={active}
          invalidationRevision={invalidationRevision}
          onAddAndSign={asset => {
            // Prepare reads the signing account directly from Horizon. Keep the selection
            // mounted so a transient read failure can be retried without rebuilding the draft.
            void prepare('add', asset.code, asset.issuer, undefined, true);
          }}
          onClose={() => {
            prepareVersion.current += 1;
            running.current = false;
            setBuilding(false);
            setError(undefined);
            if (addOnly) onDone();
            else setAddSheetOpen(false);
          }}
          signing={building || !!reviewSheet}
          submitError={error}
          visible={!reviewSheet}
        />
  ) : null;
  if (addOnly) return <>{addSheet}{reviewSheet}</>;
  if (reviewSheet && !addSheet) return reviewSheet;

  if (loadState.kind === 'loading') {
    return (
      <MessageScreen
        backLabel={t('common.back')}
        headerTitle={t('trustlines.title')}
        loading
        message={t('trustlines.loading.message')}
        onBack={onDone}
        title={t('trustlines.loading.title')}
      />
    );
  }

  if (loadState.kind === 'inactive') {
    return (
      <MessageScreen
        backLabel={t('common.back')}
        headerTitle={t('trustlines.title')}
        onBack={onDone}
        title={t('trustlines.inactive.title')}
      />
    );
  }

  if (loadState.kind === 'unsupported-account') {
    return (
      <MessageScreen
        backLabel={t('common.back')}
        headerTitle={t('trustlines.title')}
        message={t('trustlines.unsupported.message')}
        onBack={onDone}
        title={t('trustlines.unsupported.title')}
      />
    );
  }

  if (loadState.kind === 'error') {
    return (
      <MessageScreen
        actionLabel={t('trustlines.retry')}
        backLabel={t('common.back')}
        headerTitle={t('trustlines.title')}
        message={t('trustlines.load.errorMessage')}
        onAction={loadTrustlines}
        onBack={onDone}
        title={t('trustlines.load.errorTitle')}
      />
    );
  }

  return (
    <Screen scrollable={false} contentInset="none">
      <Header backLabel={t('common.back')} title={t('trustlines.title')} onBack={onDone} />
      <ScrollView
        contentContainerStyle={styles.manageContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <AccountIdentityCard
          address={account.address}
          name={account.label}
          label={t('trustlines.review.source')}
          presentation="compact-card"
        />


        <Text accessibilityRole="header" style={styles.sectionLabel}>
          {t('trustlines.assets.section')}
        </Text>
        <View style={styles.assetList}>
          {loadState.trustlines.length === 0 ? (
            <View style={styles.emptyAssets}>
              <Text accessibilityRole="header" style={styles.emptyTitle}>
                {t('trustlines.assets.emptyTitle')}
              </Text>
              <Text style={styles.emptyText}>{t('trustlines.assets.emptyMessage')}</Text>
            </View>
          ) : (
            loadState.trustlines.map(line => {
              const asset = line.asset;
              if (asset.kind !== 'credit') {
                return null;
              }
              const identity = subtitle(asset);
              const editingLimit = limitEditor?.code === asset.code && limitEditor.issuer === asset.issuer;
              return (
                <View key={`${asset.code}:${asset.issuer}`} style={styles.assetCard}>
                  <View style={styles.assetHeading}>
                    <TokenAssetIcon asset={asset} active={active} />
                    <View style={styles.assetIdentity}>
                      <Text accessibilityRole="header" style={styles.assetCode}>{asset.code}</Text>
                      <Text accessibilityLabel={asset.issuer} numberOfLines={identity.numberOfLines} style={styles.assetIssuer}>
                        {identity.text}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.assetSummary}>
                    <Text style={styles.balance}>{t('trustlines.asset.balance', { balance: stripAmountPadding(line.balance) })}</Text>
                    <Text style={styles.limitText}>
                      {t('trustlines.asset.limit', {
                        limit: stripAmountPadding(line.limit ?? t('trustlines.value.unavailable')),
                      })}
                    </Text>
                  </View>
                  {!readOnly ? (
                    <View style={styles.assetActions}>
                      <Pressable
                        accessibilityLabel={t('trustlines.asset.setLimitAccessibility', {
                          code: asset.code,
                        })}
                        accessibilityRole="button"
                        accessibilityState={{ disabled: building }}
                        disabled={building}
                        onPress={() => {
                          if (isReadOnly()) return;
                          setError(undefined);
                          setLimitEditor({
                            code: asset.code,
                            issuer: asset.issuer,
                            ...(line.limit === undefined ? {} : { currentLimit: line.limit }),
                            value: stripAmountPadding(line.limit ?? ''),
                          });
                        }}
                        style={({ pressed }) => [
                          styles.limitButton,
                          building ? styles.disabled : undefined,
                          pressed ? styles.pressed : undefined,
                        ]}
                      >
                        <Text style={styles.limitButtonText}>{t('trustlines.asset.setLimit')}</Text>
                      </Pressable>
                      <Pressable
                        accessibilityLabel={t('trustlines.asset.removeAccessibility', {
                          code: asset.code,
                        })}
                        accessibilityRole="button"
                        accessibilityState={{ disabled: building }}
                        disabled={building}
                        onPress={() => void prepare('remove', asset.code, asset.issuer)}
                        style={({ pressed }) => [
                          styles.removeButton,
                          building ? styles.disabled : undefined,
                          pressed ? styles.pressed : undefined,
                        ]}
                      >
                        <Text style={styles.removeText}>{t('trustlines.asset.remove')}</Text>
                      </Pressable>
                    </View>
                  ) : null}
                  {!readOnly && editingLimit && limitEditor ? (
                    <View style={styles.limitEditor}>
                      <Text accessibilityRole="header" style={styles.limitEditorTitle}>
                        {t('trustlines.limit.title', { code: asset.code })}
                      </Text>
                      <Text style={styles.limitEditorMeta}>
                        {t('trustlines.limit.current', {
                          limit: stripAmountPadding(limitEditor.currentLimit ?? t('trustlines.value.unavailable')),
                        })}
                      </Text>
                      <TextInput
                        accessibilityLabel={t('trustlines.limit.inputLabel', { code: asset.code })}
                        autoCorrect={false}
                        editable={!building}
                        keyboardType="decimal-pad"
                        onChangeText={value => setLimitEditor(current => (current ? { ...current, value } : current))}
                        placeholder={t('trustlines.limit.placeholder')}
                        placeholderTextColor={theme.colors.textSecondary}
                        style={styles.input}
                        value={limitEditor.value}
                      />
                      <Text style={styles.helperText}>{t('trustlines.limit.helper')}</Text>
                      <View style={styles.limitEditorActions}>
                        <Pressable
                          accessibilityLabel={t('trustlines.limit.cancel')}
                          accessibilityRole="button"
                          accessibilityState={{ disabled: building }}
                          disabled={building}
                          onPress={() => {
                            setLimitEditor(undefined);
                            setError(undefined);
                          }}
                          style={({ pressed }) => [styles.cancelLimitButton, pressed ? styles.pressed : undefined]}
                        >
                          <Text style={styles.cancelLimitText}>{t('trustlines.limit.cancel')}</Text>
                        </Pressable>
                        <Pressable
                          accessibilityLabel={t('trustlines.limit.review')}
                          accessibilityRole="button"
                          accessibilityState={{
                            disabled: building || limitEditor.value.trim().length === 0,
                          }}
                          disabled={building || limitEditor.value.trim().length === 0}
                          onPress={() => void prepare('set-limit', asset.code, asset.issuer, limitEditor.value)}
                          style={({ pressed }) => [
                            styles.reviewLimitButton,
                            building || limitEditor.value.trim().length === 0 ? styles.disabled : undefined,
                            pressed ? styles.pressed : undefined,
                          ]}
                        >
                          {building ? (
                            <ActivityIndicator color={theme.colors.onActionPrimary} />
                          ) : (
                            <Text style={styles.reviewLimitText}>{t('trustlines.limit.review')}</Text>
                          )}
                        </Pressable>
                      </View>
                    </View>
                  ) : null}
                </View>
              );
            })
          )}
        </View>

        {error && !addSheetOpen ? <Text style={styles.error}>{error}</Text> : null}
      </ScrollView>
      {!readOnly ? (
        <View style={styles.manageFooter}>
          <NativeButton
            appearance="interface-flow"
            label={t('trustlines.add.title')}
            disabled={building}
            onPress={() => {
              if (isReadOnly()) return;
              setError(undefined);
              setAddSheetOpen(true);
            }}
            variant="primary"
          />
        </View>
      ) : null}
      {addSheet}
      {reviewSheet}
    </Screen>
  );
}

function Header({ title, onBack, backLabel, disabled = false }: Readonly<{ title: string; onBack: () => void; backLabel: string; disabled?: boolean }>) {
  return <CenteredPageHeader title={title} backLabel={backLabel} onBack={onBack} backDisabled={disabled} />;
}

function MessageScreen({
  title,
  message,
  headerTitle,
  backLabel,
  onBack,
  actionLabel,
  onAction,
  loading = false,
}: Readonly<{
  title: string;
  message?: string;
  headerTitle: string;
  backLabel: string;
  onBack: () => void;
  actionLabel?: string;
  onAction?: () => void;
  loading?: boolean;
}>) {
  const styles = useThemedStyles(createManageAssetsStyles);

  return (
    <Screen scrollable={false} contentInset="none">
      <Header backLabel={backLabel} title={headerTitle} onBack={onBack} />
      <ScrollView contentContainerStyle={loading ? [styles.manageContent, styles.loadingInset] : styles.messageBody}>
        {loading ? (
          <ListLoadingPlaceholder title={title} message={message} />
        ) : (
          <>
            <View accessible={false} style={styles.messageIcon}>
              <AppIcon name="warning" size={24} color={styles.messageGlyph.color} />
            </View>
            <Text accessibilityRole="header" style={styles.messageTitle}>
              {title}
            </Text>
            {message ? <Text style={styles.messageText}>{message}</Text> : null}
          </>
        )}
        {actionLabel && onAction ? (
          <Pressable
            accessibilityLabel={actionLabel}
            accessibilityRole="button"
            onPress={onAction}
            style={({ pressed }) => [styles.messageAction, pressed ? styles.pressed : undefined]}
          >
            <Text style={styles.messageActionText}>{actionLabel}</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

function ReviewRow({ label, value, mono = false, publicIdentity = false, forceFull = false }: Readonly<{ label: string; value: string; mono?: boolean; publicIdentity?: boolean; forceFull?: boolean }>) {
  const styles = useThemedStyles(createManageAssetsStyles);

  return (
    <View style={styles.reviewRow}>
      <Text style={styles.reviewLabel}>{label}</Text>
      {publicIdentity ? <ReviewPublicValue value={value} style={styles.reviewValue} inRow forceFull={forceFull} /> : (
        <Text selectable style={[styles.reviewValue, mono ? styles.mono : undefined]}>{value}</Text>
      )}
    </View>
  );
}

function reviewActionLabel(operation: TrustlineReview['operation'], t: Translate): string {
  switch (operation) {
    case 'add':
      return t('trustlines.review.action.add');
    case 'set-limit':
      return t('trustlines.review.action.setLimit');
    case 'remove':
      return t('trustlines.review.action.remove');
  }
}

function authorizationLabel(
  authorization: NonNullable<TrustlineReview['expectedAuthorization']>,
  t: Translate,
): string {
  switch (authorization) {
    case 'full':
      return t('trustlines.authorization.status.full');
    case 'maintain-liabilities':
      return t('trustlines.authorization.status.maintainLiabilities');
    case 'unauthorized':
      return t('trustlines.authorization.status.unauthorized');
  }
}

function systemAuthReason(review: TrustlineReview, t: Translate): string {
  switch (review.operation) {
    case 'add':
      return t('trustlines.authorization.systemAuthReason.add', { code: review.asset.code });
    case 'set-limit':
      return t('trustlines.authorization.systemAuthReason.setLimit', { code: review.asset.code });
    case 'remove':
      return t('trustlines.authorization.systemAuthReason.remove', { code: review.asset.code });
  }
}

function resultTitle(result: TrustlineSubmissionResult, t: Translate): string {
  return t(`trustlines.result.${result.status}.title`);
}

function resultDescription(result: TrustlineSubmissionResult, t: Translate): string {
  switch (result.status) {
    case 'submitted':
      return result.ledger === undefined
        ? t('trustlines.result.submitted.description', { hash: result.hash })
        : t('trustlines.result.submitted.descriptionWithLedger', {
            hash: result.hash,
            ledger: result.ledger,
          });
    case 'rejected':
      return result.resultCode
        ? t('trustlines.result.rejected.descriptionWithCode', {
            hash: result.transactionHash,
            resultCode: result.resultCode,
          })
        : t('trustlines.result.rejected.description', {
            hash: result.transactionHash,
          });
    case 'uncertain':
      return t('trustlines.result.uncertain.description', {
        hash: result.transactionHash,
      });
    case 'authorization-blocked':
      return t('trustlines.result.authorization-blocked.description', {
        availableWeight: result.availableWeight,
        requiredWeight: result.requiredWeight,
      });
    case 'unsupported-signer':
      return t('trustlines.result.unsupported-signer.description');
    case 'watch-only':
      return t('trustlines.result.watch-only.description');
    case 'unsupported-account-signers':
      return t('trustlines.result.unsupported-account-signers.description');
    case 'passphrase-required':
      return t('trustlines.result.passphrase-required.description');
  }
}

const TRUSTLINE_ERROR_KEYS: Readonly<Record<string, string>> = {
  'invalid-passcode': 'trustlines.error.invalidPassphrase',
  'invalid-passphrase': 'trustlines.error.invalidPassphrase',
  'protected-signer-envelope-missing': 'trustlines.error.protectedSignerMissing',
  'user-cancel': 'trustlines.error.userCancel',
  'system-auth-unavailable': 'trustlines.error.systemAuthUnavailable',
  'system-auth-not-enrolled': 'trustlines.error.systemAuthNotEnrolled',
  'system-auth-invalidated': 'trustlines.error.systemAuthInvalidated',
  'system-auth-failed': 'trustlines.error.systemAuthFailed',
  'auth-in-progress': 'trustlines.error.authInProgress',
  timeout: 'trustlines.error.timeout',
  'review-expired': 'trustlines.error.reviewExpired',
  'invalid-trustline-limit': 'trustlines.error.invalidLimit',
  'trustline-limit-below-commitment': 'trustlines.error.limitBelowCommitment',
  'trustline-not-found': 'trustlines.error.notFound',
  'trustline-already-exists': 'trustlines.error.alreadyExists',
  'trustline-issuer-account-inactive': 'trustlines.error.issuerInactive',
  'trustline-issuer-cannot-trust-own-asset': 'trustlines.error.ownAsset',
  'trustline-source-account-inactive': 'trustlines.error.sourceInactive',
  'trustline-remove-nonzero-balance-or-liabilities': 'trustlines.error.removeNonzero',
  'invalid-trustline-asset-code': 'trustlines.error.invalidAsset',
  'invalid-trustline-asset-issuer': 'trustlines.error.invalidAsset',
  'trustline-network-mismatch': 'trustlines.error.contextChanged',
  'trustline-requires-classic-account': 'trustlines.error.classicOnly',
  'invalid-ledger-reserve-or-fee': 'trustlines.error.ledgerData',
  'trustline-insufficient-xlm-for-reserve-and-fee': 'trustlines.error.insufficientXlm',
  'trustline-remove-used-by-liquidity-pool': 'trustlines.error.liquidityPool',
  'trustline-review-operation-state-changed': 'trustlines.error.stateChanged',
  'trustline-review-limit-state-changed': 'trustlines.error.stateChanged',
  'trustline-review-authorization-state-changed': 'trustlines.error.stateChanged',
  'trustline-review-clawback-state-changed': 'trustlines.error.stateChanged',
  'trustline-built-transaction-context-mismatch': 'trustlines.error.contextChanged',
  'trustline-review-context-mismatch': 'trustlines.error.contextChanged',
  'trustline-review-account-mismatch': 'trustlines.error.contextChanged',
  'trustline-review-operation-xdr-mismatch': 'trustlines.error.contextChanged',
  'trustline-source-account-mismatch': 'trustlines.error.contextChanged',
  'trustline-issuer-account-mismatch': 'trustlines.error.contextChanged',
  'invalid-stellar-amount': 'trustlines.error.invalidLimit',
};

function readableError(error: unknown, t: Translate): string {
  const messages: Record<string, string> = {};
  for (const [code, key] of Object.entries(TRUSTLINE_ERROR_KEYS)) {
    messages[code] = t(key);
  }

  return projectFeatureError(error, {
    fallbackMessage: t('trustlines.error.generic'),
    messages,
  }).message;
}
