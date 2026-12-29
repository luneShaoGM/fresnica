import React from 'react';
import { View, useWindowDimensions } from 'react-native';
import { styles } from './styles';
import { BottomSheet } from '../BottomSheet';

type Props = React.PropsWithChildren<
  Readonly<{
    visible?: boolean;
    busy: boolean;
    onClose: () => void;
    closeLabel: string;
    title: string;
    headerActions?: React.ComponentProps<typeof BottomSheet>['headerActions'];
  }>
>;

export function TransactionReviewSheet({ visible = true, busy, onClose, closeLabel, title, headerActions, children }: Props) {
  const { height } = useWindowDimensions();
  return (
    <BottomSheet
      visible={visible}
      variant="content"
      avoidAndroidKeyboard
      title={title}
      headerActions={headerActions}
      closeLabel={closeLabel}
      closeDisabled={busy}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <View style={[styles.body, { maxHeight: Math.round(height * 0.85) - 40 }]}>{children}</View>
    </BottomSheet>
  );
}
