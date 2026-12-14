import CameraOff from 'lucide-react-native/icons/camera-off';
import Eye from 'lucide-react-native/icons/eye';
import KeyRound from 'lucide-react-native/icons/key-round';
import GitFork from 'lucide-react-native/icons/git-fork';
import Hash from 'lucide-react-native/icons/hash';
import Languages from 'lucide-react-native/icons/languages';
import Copy from 'lucide-react-native/icons/copy';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import ChevronLeft from 'lucide-react-native/icons/chevron-left';
import Ellipsis from 'lucide-react-native/icons/ellipsis';
import React from 'react';
import ArrowDownLeft from 'lucide-react-native/icons/arrow-down-left';
import ArrowRightLeft from 'lucide-react-native/icons/arrow-right-left';
import ArrowUpRight from 'lucide-react-native/icons/arrow-up-right';
import FileText from 'lucide-react-native/icons/file-text';
import History from 'lucide-react-native/icons/history';
import Plus from 'lucide-react-native/icons/plus';
import RefreshCw from 'lucide-react-native/icons/refresh-cw';
import SlidersHorizontal from 'lucide-react-native/icons/sliders-horizontal';
import ArrowDownUp from 'lucide-react-native/icons/arrow-down-up';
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
import Keyboard from 'lucide-react-native/icons/keyboard';
import List from 'lucide-react-native/icons/list';
import ListFilter from 'lucide-react-native/icons/list-filter';
import Star from 'lucide-react-native/icons/star';
import X from 'lucide-react-native/icons/x';
import { useAppTheme } from '@ui/theme';

const icons = { eye: Eye, keyRound: KeyRound, gitFork: GitFork, cameraOff: CameraOff, hash: Hash, languages: Languages,
  copy: Copy, chevronRight: ChevronRight, chevronLeft: ChevronLeft, ellipsis: Ellipsis,
  arrowDownLeft: ArrowDownLeft, arrowRightLeft: ArrowRightLeft, arrowUpRight: ArrowUpRight, fileText: FileText, history: History, plus: Plus, refresh: RefreshCw, settings: SlidersHorizontal, switchAssets: ArrowDownUp,
  check: Check, chevronDown: ChevronDown, arrowLeft: ArrowLeft, chevronUp: ChevronUp, wallet: Wallet, close: X, contact: ContactRound,
  search: Search, scan: ScanLine, warning: CircleAlert, clock: Clock, keyboard: Keyboard, list: List, listFilter: ListFilter, star: Star, starFilled: Star } as const;

export type AppIconName = keyof typeof icons;

// The surrounding control owns its accessible label and hit target.
export function AppIcon({ name, color, size = 20 }: Readonly<{
  name: AppIconName;
  color?: string;
  size?: number;
}>) {
  const theme = useAppTheme();
  const Icon = icons[name];
  const tint = color ?? theme.colors.textPrimary;
  return <Icon accessible={false} size={size} color={tint} fill={name === 'starFilled' ? tint : undefined} strokeWidth={1.9} />;
}
