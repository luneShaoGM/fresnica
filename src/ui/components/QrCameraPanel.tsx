import React from "react";
import { View } from "react-native";
import { useThemedStyles } from "@ui/theme";
import { AppIcon } from "./AppIcon";
import { NativeButton } from "./NativeButton";
import { NativeIconButton } from "./NativeIconButton";
import { createStyles } from "./QrCameraPanel.styles";

type CameraProps = Readonly<{
  active: boolean;
  torchEnabled: boolean;
  onCode(value: string): void;
  onError(): void;
}>;

type Props = CameraProps &
  Readonly<{
    ScannerView: React.ComponentType<CameraProps>;
    cameraLabel: string;
    torchLabel: string;
    onToggleTorch(): void;
    compact?: boolean;
    children?: React.ReactNode;
  }>;

export function QrCameraPanel({
  ScannerView,
  cameraLabel,
  torchLabel,
  onToggleTorch,
  compact = false,
  children,
  ...camera
}: Props) {
  const styles = useThemedStyles(createStyles);
  return (
    <>
      <View
        accessibilityLabel={cameraLabel}
        style={[styles.frame, compact ? styles.compact : styles.page]}
      >
        <ScannerView {...camera} />
      </View>
      <View style={compact ? [styles.controls, styles.compactControls] : styles.controls}>
        {compact ? (
          <NativeIconButton
            label={torchLabel}
            outlineCircle
            selected={camera.torchEnabled}
            icon={<AppIcon name={camera.torchEnabled ? "flashlight" : "flashlightOff"} />}
            disabled={!camera.active}
            onPress={onToggleTorch}
          />
        ) : (
          <NativeButton
            label={torchLabel}
            variant="secondary"
            appearance="interface-flow"
            disabled={!camera.active}
            onPress={onToggleTorch}
          />
        )}
        {children}
      </View>
    </>
  );
}
