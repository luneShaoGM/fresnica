import React from 'react';
import { View, useWindowDimensions } from 'react-native';
import { useLocalization } from '../../../locale';
import { styles } from './styles';
import { BottomSheet } from '../BottomSheet';

type Props = React.PropsWithChildren<
  Readonly<{
    visible?: boolean;
    busy: boolean;
    onClose: () => void;
    closeLabel: string;
    backLabel?: string;
    authorizing?: boolean;
    headerActions?: React.ComponentProps<typeof BottomSheet>['headerActions'];
  }>
>;

export function TransactionReviewSheet({ visible = true, busy, onClose, closeLabel, backLabel, authorizing = false, headerActions, children }: Props) {
  const { t } = useLocalization();
  const { height } = useWindowDimensions();
  return (
    <BottomSheet
      visible={visible}
      variant="content"
      avoidAndroidKeyboard
      title={t(authorizing ? 'passphrase.prompt.title' : 'review.title')}
      headerActions={headerActions}
      closeLabel={authorizing ? backLabel ?? t('common.back') : closeLabel}
      dismissAsBack={authorizing}
      closeDisabled={busy}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <View style={[styles.body, { maxHeight: Math.round(height * 0.85) - 40 }]}>{children}</View>
    </BottomSheet>
  );
}
