import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AppState, Text, View } from 'react-native';
import { XLM_QUOTE_TTL_MS, xlmAmountFromFiat, type FiatCurrency, type XlmQuote, type XlmQuotePort } from '@capabilities/valuation/xlmQuote';
import { useXlmQuote } from '@features/valuation/useXlmQuote';
import { AppModal } from '@ui/components/AppModal';
import { NativeButton } from '@ui/components/NativeButton';
import { NativeField } from '@ui/components/NativeField';
import { useThemedStyles } from '@ui/theme';
import { useLocalization } from '../../locale';
import { createSendFormStyles } from './styles';

type Draft = Readonly<{ id: symbol; text: string; pinned?: XlmQuote; current: () => boolean }>;
function fresh(quote: XlmQuote | undefined, currency: FiatCurrency) {
  return quote !== undefined && xlmAmountFromFiat('1', quote, currency, Date.now()) !== undefined;
}
type Props = Readonly<{
  quotes: XlmQuotePort; currency: FiatCurrency;
  capture: () => () => boolean; onApply: (amount: string) => void;
}>;

// Only the explicit Apply action may write XLM into the payment draft. Fiat,
// quotes and UI approval are never propagated to review or to the signer.
export function SendFiatAmount({ quotes, currency, capture, onApply }: Props) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createSendFormStyles);
  const [draft, setDraft] = useState<Draft>();
  const owner = useRef<Draft | undefined>(undefined);
  const update = (next?: Draft) => { owner.current = next; setDraft(next); };
  const close = useCallback(() => { owner.current = undefined; setDraft(undefined); }, []);
  useLayoutEffect(() => {
    // Provider replacement must retire the displayed price, including queued callbacks.
    owner.current = undefined;
    setDraft(undefined);
    return () => { owner.current = undefined; };
  }, [quotes, currency]);
  useEffect(() => {
    const listener = AppState.addEventListener('change', state => { if (state !== 'active') close(); });
    return () => listener.remove();
  }, [close]);
  const live = useXlmQuote(quotes, currency, draft !== undefined);

  useEffect(() => {
    const current = owner.current;
    if (current && current.current() && !current.pinned && live && fresh(live, currency)) {
      update({ ...current, pinned: live });
    }
  // Only pin the first quote. Polling must never reprice an existing preview.
  }, [live, draft?.id, currency]);

  const pinned = draft?.pinned;
  const [, refresh] = useState(0);
  useEffect(() => {
    if (!pinned) return;
    const timer = setTimeout(() => refresh(n => n + 1), Math.max(0, pinned.updatedAt + XLM_QUOTE_TTL_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [pinned]);
  const preview = draft && pinned ? xlmAmountFromFiat(draft.text, pinned, currency, Date.now()) : undefined;
  const open = () => {
    const current = capture();
    if (!owner.current && AppState.currentState === 'active' && current()) {
      update({ id: Symbol(), text: '', current });
    }
  };
  const apply = () => {
    if (!draft || !preview || !pinned || draft !== owner.current || !draft.current() || AppState.currentState !== 'active') return;
    if (xlmAmountFromFiat(draft.text, pinned, currency, Date.now()) !== preview) return;
    close();
    onApply(preview);
  };
  return <>
    <NativeButton label={t('request.fiat.open', { currency })} variant="quiet" onPress={open} />
    {draft ? <AppModal visible presentation="sheet" contentSized scrollable swipeToDismiss avoidAndroidKeyboard
      title={t('request.fiat.open', { currency })} closeLabel={t('common.close')}
      dragDismissLabel={t('common.dragDownToClose')} onRequestClose={() => { if (owner.current?.id === draft.id) close(); }}>
      <View style={styles.recipientActions}>
        <NativeField label={t('request.fiat.input', { currency })} keyboardType="decimal-pad"
          maxLength={24} value={draft.text}
          onChangeText={text => {
            const current = owner.current;
            if (current?.id === draft.id && current.current()) update({ ...current, text });
          }} />
        <Text style={styles.fieldHint}>
          {fresh(pinned, currency) && pinned ? t('request.fiat.rate', { currency, rate: pinned.rate })
            : t(pinned ? 'request.fiat.expired' : 'request.fiat.unavailable')}
        </Text>
        {preview ? <Text accessibilityLiveRegion="polite" style={styles.recipientSummary}>{t('send.fiat.preview', { amount: preview })}</Text>
          : draft.text && fresh(pinned, currency) ? <Text style={styles.error}>{t('request.fiat.invalid')}</Text> : null}
        {pinned && !fresh(pinned, currency) ? <NativeButton label={t('request.fiat.newQuote')} disabled={!fresh(live, currency)} onPress={() => {
          if (draft === owner.current && draft.current() && live && fresh(live, currency)) update({ ...draft, pinned: live });
        }} /> : <NativeButton label={t('request.fiat.apply')} disabled={!preview} onPress={apply} />}
        <NativeButton label={t('request.fiat.cancel')} variant="secondary" onPress={() => { if (owner.current?.id === draft.id) close(); }} />
      </View>
    </AppModal> : null}
  </>;
}
