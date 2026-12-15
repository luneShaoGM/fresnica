import React from 'react';
import { ScrollView, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { useThemedStyles } from '@ui/theme';

import { SelectOverlayHost } from '../SelectField/SelectOverlay';
import { createStyles } from './styles';

export type ScreenProps = React.PropsWithChildren<
  Readonly<{
    nativeID?: string;
    eyebrow?: string;
    title?: string;
    description?: string;
    keyboardShouldPersistTaps?: 'always' | 'never' | 'handled';
    leading?: React.ReactNode;
    scrollable?: boolean;
    contentInset?: 'default' | 'none';
    safeAreaEdges?: readonly Edge[];
    safeAreaTone?: 'background' | 'surface';
    contentContainerStyle?: StyleProp<ViewStyle>;
  }>
>;

export function Screen({
  children,
  nativeID,
  eyebrow,
  title,
  description,
  keyboardShouldPersistTaps,
  leading,
  scrollable = true,
  contentInset = 'default',
  safeAreaEdges = ['top', 'right', 'bottom', 'left'],
  safeAreaTone = 'background',
  contentContainerStyle,
}: ScreenProps) {
  const styles = useThemedStyles(createStyles);

  const content = (
    <>
      {leading ? <View>{leading}</View> : null}
      {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
      {title ? <Text style={styles.title}>{title}</Text> : null}
      {description ? <Text style={styles.description}>{description}</Text> : null}
      {children}
    </>
  );

  const containerStyle = [
    styles.screen,
    contentInset === 'none' ? styles.screenFlush : undefined,
    contentContainerStyle,
  ];

  return (
    <SafeAreaView
      nativeID={nativeID}
      testID={nativeID}
      edges={safeAreaEdges}
      style={safeAreaTone === 'surface' ? [styles.safeArea, styles.safeAreaSurface] : styles.safeArea}
    >
      <SelectOverlayHost>
        {scrollable ? (
          <ScrollView
            contentContainerStyle={containerStyle}
            keyboardShouldPersistTaps={keyboardShouldPersistTaps}
            style={styles.scrollView}
          >
            {content}
          </ScrollView>
        ) : (
          <View style={[styles.staticScreen, ...containerStyle]}>{content}</View>
        )}
      </SelectOverlayHost>
    </SafeAreaView>
  );
}
