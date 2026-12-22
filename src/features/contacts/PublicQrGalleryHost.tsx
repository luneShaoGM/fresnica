import React, { useEffect, useState } from 'react';
import { AppState, BackHandler, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import { useThemedStyles } from '@ui/theme';
import type { PublicQrGalleryViewProps } from '@capabilities/request/RequestScannerViewPort';
import { useLocalization } from '../../locale';
import { createStyles } from './PublicQrGalleryHost.styles';
import { createPublicQrGallerySession, PublicQrGalleryContext, type PublicGalleryOwner } from './publicQrGallery';

export function PublicQrGalleryHost({
  GalleryView,
  children,
}: Readonly<{
  GalleryView: React.ComponentType<PublicQrGalleryViewProps>;
  children: React.ReactNode;
}>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const [visible, setVisible] = useState<PublicGalleryOwner>();
  const [session] = useState(() => createPublicQrGallerySession(() => AppState.currentState === 'active', setVisible));
  useEffect(() => {
    if (!visible) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      session.finish(visible, { status: 'cancelled' });
      return true;
    });
    return () => back.remove();
  }, [session, visible]);

  return (
    <PublicQrGalleryContext.Provider value={session.open}>
      <View
        style={styles.container}
        accessibilityElementsHidden={!!visible}
        importantForAccessibility={visible ? 'no-hide-descendants' : 'auto'}
      >
        {children}
      </View>
      {visible ? (
        <View
          style={[styles.overlay, { paddingTop: insets.top, paddingBottom: insets.bottom }]}
          accessibilityViewIsModal
        >
          <CenteredPageHeader
            title={t('request.ingress.scan.photo')}
            backLabel={t('common.cancel')}
            close
            onBack={() => session.finish(visible, { status: 'cancelled' })}
          />
          <GalleryView active onResult={result => session.finish(visible, result)} />
        </View>
      ) : null}
    </PublicQrGalleryContext.Provider>
  );
}
