import Svg, { Path, Rect } from 'react-native-svg';
import Flashlight from 'lucide-react-native/icons/flashlight';
import FlashlightOff from 'lucide-react-native/icons/flashlight-off';
import Images from 'lucide-react-native/icons/images';
import House from 'lucide-react-native/icons/house';
import LockKeyhole from 'lucide-react-native/icons/lock-keyhole';
import Fingerprint from 'lucide-react-native/icons/fingerprint-pattern';
import Share2 from 'lucide-react-native/icons/share-2';
import Trash2 from 'lucide-react-native/icons/trash-2';
import Globe from 'lucide-react-native/icons/globe';
import Info from 'lucide-react-native/icons/info';
import CircleHelp from 'lucide-react-native/icons/circle-help';
import Link2 from 'lucide-react-native/icons/link-2';
import EyeOff from 'lucide-react-native/icons/eye-off';
import ShieldCheck from 'lucide-react-native/icons/shield-check';
import Lock from 'lucide-react-native/icons/lock';
import SlidersVertical from 'lucide-react-native/icons/sliders-vertical';
import BookUser from 'lucide-react-native/icons/book-user';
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
import ArrowLeftRight from 'lucide-react-native/icons/arrow-left-right';
import ArrowUpRight from 'lucide-react-native/icons/arrow-up-right';
import ExternalLink from 'lucide-react-native/icons/external-link';
import FileText from 'lucide-react-native/icons/file-text';
import History from 'lucide-react-native/icons/history';
import Clipboard from 'lucide-react-native/icons/clipboard';
import ListX from 'lucide-react-native/icons/list-x';
import Plus from 'lucide-react-native/icons/plus';
import Pencil from 'lucide-react-native/icons/pencil';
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

type NavigationGlyphProps = Readonly<{
  accessible: boolean;
  color: string;
  size: number;
  strokeWidth: number;
}>;

// Interface Flow 1.1 specifies these outlines independently of Lucide's
// same-named glyphs, which have different geometry in the installed release.
function NavigationDapps({ accessible, color, size, strokeWidth }: NavigationGlyphProps) {
  return (
    <Svg accessible={accessible} width={size} height={size} viewBox="0 0 24 24"
      fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Rect x={3} y={3} width={7} height={7} rx={1.5} />
      <Rect x={14} y={3} width={7} height={7} rx={1.5} />
      <Rect x={3} y={14} width={7} height={7} rx={1.5} />
      <Rect x={14} y={14} width={7} height={7} rx={1.5} />
    </Svg>
  );
}

function NavigationSettings({ accessible, color, size, strokeWidth }: NavigationGlyphProps) {
  return (
    <Svg accessible={accessible} width={size} height={size} viewBox="0 0 24 24"
      fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M4 7h9m4 0h3M4 17h3m4 0h9" />
      <Path d="M13 4v6M7 14v6" />
    </Svg>
  );
}

const icons = { house: House, navigationDapps: NavigationDapps, navigationSettings: NavigationSettings, eye: Eye, keyRound: KeyRound, gitFork: GitFork, cameraOff: CameraOff, hash: Hash, languages: Languages,
  bookUser: BookUser,
  slidersVertical: SlidersVertical,
  lock: Lock,
  shieldCheck: ShieldCheck,
  eyeOff: EyeOff,
  link: Link2, externalLink: ExternalLink,
  circleHelp: CircleHelp,
  info: Info,
  globe: Globe,
  trash: Trash2,
  share: Share2,
  fingerprint: Fingerprint,
  lockKeyhole: LockKeyhole,
  clipboard: Clipboard,
  listX: ListX,
  pencil: Pencil, copy: Copy, chevronRight: ChevronRight, chevronLeft: ChevronLeft, ellipsis: Ellipsis,
  flashlight: Flashlight, flashlightOff: FlashlightOff, images: Images,
  arrowDownLeft: ArrowDownLeft, arrowLeftRight: ArrowLeftRight, arrowRightLeft: ArrowRightLeft, arrowUpRight: ArrowUpRight, fileText: FileText, history: History, plus: Plus, refresh: RefreshCw, settings: SlidersHorizontal, switchAssets: ArrowDownUp,
  check: Check, chevronDown: ChevronDown, arrowLeft: ArrowLeft, chevronUp: ChevronUp, wallet: Wallet, close: X, contact: ContactRound,
  search: Search, scan: ScanLine, warning: CircleAlert, clock: Clock, keyboard: Keyboard, list: List, listFilter: ListFilter, star: Star, starFilled: Star } as const;

export type AppIconName = keyof typeof icons;

// The surrounding control owns its accessible label and hit target.
export function AppIcon({
  name,
  color,
  fill,
  size = 20,
}: Readonly<{
  name: AppIconName;
  color?: string;
  fill?: 'none';
  size?: number;
}>) {
  const theme = useAppTheme();
  if (name === 'navigationDapps' || name === 'navigationSettings') {
    const Glyph = icons[name];
    return <Glyph accessible={false} size={size} color={color ?? theme.colors.textPrimary} strokeWidth={1.9} />;
  }
  const Icon = icons[name];
  const tint = color ?? theme.colors.textPrimary;
  return <Icon accessible={false} size={size} color={tint} fill={name === 'starFilled' ? tint : (fill ?? 'none')} strokeWidth={1.9} />;
}
