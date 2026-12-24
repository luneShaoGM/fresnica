import React, { useEffect, useMemo, useState } from 'react';
import { AppState, BackHandler, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CenteredPageHeader } from '@ui/components/CenteredPageHeader/CenteredPageHeader';
import { useThemedStyles } from '@ui/theme';
import type { PublicQrGalleryViewProps, RecoveryQrGalleryViewProps } from '@capabilities/request/RequestScannerViewPort';
import { useLocalization } from '../../locale';
import { createStyles } from './PublicQrGalleryHost.styles';
import { createPublicQrGallerySession, PublicQrGalleryContext, type GalleryOwner } from './publicQrGallery';

export function PublicQrGalleryHost({
  GalleryView,
  RecoveryView,
  children,
}: Readonly<{
  GalleryView: React.ComponentType<PublicQrGalleryViewProps>;
  RecoveryView?: React.ComponentType<RecoveryQrGalleryViewProps>;
  children: React.ReactNode;
}>) {
  const { t } = useLocalization();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const [visible, setVisible] = useState<GalleryOwner>();
  const [session] = useState(() => createPublicQrGallerySession(() => AppState.currentState === 'active', setVisible));
  useEffect(() => {
    if (!visible) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      session.finish(visible, { status: 'cancelled' });
      return true;
    });
    return () => back.remove();
  }, [session, visible]);

  const open = useMemo(() => Object.assign((owner: Parameters<typeof session.open>[0]) => session.open(owner),
    { openRecovery: RecoveryView ? session.open : undefined }), [session, RecoveryView]);

  return (
    <PublicQrGalleryContext.Provider value={open}>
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
          {'kind' in visible ? RecoveryView && (
            <RecoveryView active kind={visible.kind} isCurrent={() => session.isCurrent(visible)}
              onResult={result => session.finish(visible, result)} />
          ) : <GalleryView active onResult={result => session.finish(visible, result)} />}
        </View>
      ) : null}
    </PublicQrGalleryContext.Provider>
  );
}
