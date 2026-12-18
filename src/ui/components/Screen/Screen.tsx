import React from 'react';
import { ScrollView, Text, View, type ColorValue, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaInsetsContext, SafeAreaView, type Edge } from 'react-native-safe-area-context';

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
    safeAreaBackgroundColor?: ColorValue;
    safeAreaFromProvider?: boolean;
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
  safeAreaBackgroundColor,
  safeAreaFromProvider = false,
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

  const safeAreaStyle = [
    styles.safeArea,
    safeAreaTone === 'surface' ? styles.safeAreaSurface : undefined,
    safeAreaBackgroundColor ? { backgroundColor: safeAreaBackgroundColor } : undefined,
  ];
  const body = (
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
  );

  const nativeArea = <SafeAreaView nativeID={nativeID} testID={nativeID} edges={safeAreaEdges} style={safeAreaStyle}>{body}</SafeAreaView>;
  if (!safeAreaFromProvider) return nativeArea;

  // Tab roots remount after backgrounding. Use the existing window insets on
  // their first layout instead of waiting for a new native view to measure.
  return (
    <SafeAreaInsetsContext.Consumer>
      {insets => insets ? (
        <View nativeID={nativeID} testID={nativeID} style={[safeAreaStyle, {
          paddingTop: safeAreaEdges.includes('top') ? insets.top : 0,
          paddingRight: safeAreaEdges.includes('right') ? insets.right : 0,
          paddingBottom: safeAreaEdges.includes('bottom') ? insets.bottom : 0,
          paddingLeft: safeAreaEdges.includes('left') ? insets.left : 0,
        }]}>{body}</View>
      ) : nativeArea}
    </SafeAreaInsetsContext.Consumer>
  );
}
