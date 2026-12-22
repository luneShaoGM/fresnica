import React from 'react';
import { AccountIdentityCard } from '@ui/components';
import { AppIcon } from '@ui/components/AppIcon';
import { formatPublicAddress } from '@ui/formatPublicAddress';
import { AccountAvatar } from '../contacts/AccountAvatar';

export function SendPayerCard({ name, address, active, canChoose = false }: Readonly<{
  name: string;
  address: string;
  active: boolean;
  canChoose?: boolean;
}>) {
  return (
    <AccountIdentityCard
      label=""
      presentation="field"
      name={name.trim() && name !== address ? name : formatPublicAddress(address)}
      address={address}
      avatar={<AccountAvatar address={address} active={active} />}
      trailing={canChoose && active ? <AppIcon name="chevronDown" size={18} /> : undefined}
    />
  );
}
