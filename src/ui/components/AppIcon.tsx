import React from 'react';
import Check from 'lucide-react-native/icons/check';
import ChevronDown from 'lucide-react-native/icons/chevron-down';
import ArrowLeft from 'lucide-react-native/icons/arrow-left';
import ChevronUp from 'lucide-react-native/icons/chevron-up';
import CircleAlert from 'lucide-react-native/icons/circle-alert';
import Clock from 'lucide-react-native/icons/clock';
import ContactRound from 'lucide-react-native/icons/contact-round';
import ScanLine from 'lucide-react-native/icons/scan-line';
import Search from 'lucide-react-native/icons/search';
import Wallet from 'lucide-react-native/icons/wallet';
import X from 'lucide-react-native/icons/x';
import { useAppTheme } from '@ui/theme';

const icons = { check: Check, chevronDown: ChevronDown, arrowLeft: ArrowLeft, chevronUp: ChevronUp, wallet: Wallet, close: X, contact: ContactRound,
  search: Search, scan: ScanLine, warning: CircleAlert, clock: Clock } as const;

export type AppIconName = keyof typeof icons;

// The surrounding control owns its accessible label and hit target.
export function AppIcon({ name, color, size = 20 }: Readonly<{
  name: AppIconName;
  color?: string;
  size?: number;
}>) {
  const theme = useAppTheme();
  const Icon = icons[name];
  return <Icon accessible={false} size={size} color={color ?? theme.colors.textPrimary} strokeWidth={1.9} />;
}
