import React from 'react';
import { AccountIdentityCard } from '@ui/components';
import { AppIcon } from '@ui/components/AppIcon';
import { AccountAvatar } from '../contacts/AccountAvatar';

export function SendPayerCard({ name, address, fullAddress, active, canChoose = false }: Readonly<{
  name: string;
  address: string;
  fullAddress?: boolean;
  active: boolean;
  canChoose?: boolean;
}>) {
  return (
    <AccountIdentityCard
      label=""
      presentation="inline-field"
      fullAddress={fullAddress}
      name={name === address ? '' : name}
      address={address}
      avatar={<AccountAvatar address={address} active={active} size={32} />}
      trailing={canChoose && active ? <AppIcon name="chevronDown" size={18} /> : undefined}
    />
  );
}
