import React from 'react';
import { ScrollView, Text, View } from 'react-native';

import { SkeletonBlock } from '@ui/components/SkeletonBlock/SkeletonBlock';
import { useLocalization } from '../../locale';
import { useThemedStyles } from '../../ui/theme';
import { createAssetPickerStyles } from '../assets/assetPickerStyles';
import { createSendFormStyles, createSendSkeletonStyles } from './styles';

/** Cold Send opens on Details; Recipient and Memo belong to the following step. */
export function SendFormSkeleton({ payerPicker, children }: React.PropsWithChildren<{
  payerPicker?: React.ReactNode;
}>) {
  const { t } = useLocalization();
  const form = useThemedStyles(createSendFormStyles);
  const asset = useThemedStyles(createAssetPickerStyles);
  const shape = useThemedStyles(createSendSkeletonStyles);
  return (
    <>
      <ScrollView contentContainerStyle={form.content} showsVerticalScrollIndicator={false}>
        {payerPicker ? (
          <View style={form.memoPicker}>{payerPicker}</View>
        ) : (
          <View style={form.fromCard} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <SkeletonBlock style={shape.wallet} />
            <SkeletonBlock style={shape.accountName} />
          </View>
        )}
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityState={{ busy: true }}
          accessibilityLabel={t('send.loading.balances')}
        >
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Text style={form.sectionLabel}>{t('send.form.asset')}</Text>
            <View style={[form.assetPicker, asset.row, asset.flowTrigger]}>
              <SkeletonBlock style={shape.tokenIcon} />
              <View style={asset.body}>
                <SkeletonBlock style={shape.accountName} />
                <SkeletonBlock style={shape.detailLine} />
              </View>
            </View>
            <Text style={form.sectionLabel}>{t('send.form.amount')}</Text>
            <View style={form.amountBox}>
              <View style={[form.amountEntry, shape.amountRow]}>
                <SkeletonBlock style={shape.amount} />
                <SkeletonBlock style={shape.currency} />
              </View>
              <View style={form.amountAvailability}>
                <SkeletonBlock style={shape.detailLine} />
              </View>
            </View>
            <Text style={form.fieldHint}>{t('send.form.amountHint')}</Text>
          </View>
        </View>
        {children}
      </ScrollView>
      <View style={form.bottomBar} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <SkeletonBlock style={[form.reviewButton, shape.footer]} />
      </View>
    </>
  );
}
