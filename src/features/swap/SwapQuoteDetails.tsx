import React from 'react';
import { Text, View } from 'react-native';
import { useThemedStyles } from '@ui/theme';
import { createSwapPreviewStyles } from './styles';

export function SwapQuoteDetails({ children }: React.PropsWithChildren) {
  const styles = useThemedStyles(createSwapPreviewStyles);
  return (
    <View style={styles.quoteDetails} testID="swap-quote-details">
      {React.Children.toArray(children).map((row, index) => (
        <View key={index} style={index > 0 ? styles.quoteDetailDivider : undefined}>
          {row}
        </View>
      ))}
    </View>
  );
}

export function SwapQuoteLine({ label, value }: Readonly<{ label: string; value: string }>) {
  const styles = useThemedStyles(createSwapPreviewStyles);
  return (
    <View style={styles.quoteDetailRow}>
      <Text style={styles.quoteDetailLabel}>{label}</Text>
      <Text selectable style={styles.quoteDetailValue}>{value}</Text>
    </View>
  );
}
