import { StyleSheet } from "react-native";
import type { AppTheme } from "@ui/theme";

export const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    frame: {
      overflow: "hidden",
      borderRadius: theme.radii.md,
      backgroundColor: theme.colors.surfaceMuted,
    },
    compact: { flex: 1, minHeight: 160 },
    page: { height: 380 },
    controls: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing.sm },
    compactControls: { justifyContent: "space-between", alignItems: "center" },
  });
