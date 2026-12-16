import React from 'react';
import { AppIcon } from './AppIcon';

export function SmallChevron({ color, up = false }: Readonly<{ color: string; up?: boolean }>) {
  return <AppIcon name={up ? 'chevronUp' : 'chevronDown'} color={color} size={20} />;
}

export function SmallClock({ color }: Readonly<{ color: string }>) {
  return <AppIcon name="clock" color={color} size={18} />;
}

export function SmallLock({ color }: Readonly<{ color: string }>) {
  return <AppIcon name="lockKeyhole" color={color} size={12} />;
}

export function SmallCopy({ color }: Readonly<{ color: string }>) {
  return <AppIcon name="copy" color={color} size={14} />;
}

const walletActionIcons = { send: 'arrowUpRight', receive: 'arrowDownLeft', swap: 'arrowLeftRight' } as const;

export function WalletActionIcon({ kind, color, size = 20 }: Readonly<{
  kind: keyof typeof walletActionIcons;
  color: string;
  size?: number;
}>) {
  return <AppIcon name={walletActionIcons[kind]} color={color} size={size} />;
}
