import React, { useState, useSyncExternalStore } from 'react';
import { favoriteAssetKeysForAccount, toggleFavoriteAsset } from '@capabilities/preferences/assetFavorites';
import { DEFAULT_GENERAL_PREFERENCES, type GeneralPreferenceController } from '@capabilities/preferences/generalPreferences';
import { assetKey } from '@capabilities/stellar/classicAmounts';
import { AssetDetailsSheet } from '@features/home/AssetDetailsSheet';

const subscribeNothing = () => () => {};
const defaults = () => DEFAULT_GENERAL_PREFERENCES;

export function AssetDetailsWithFavorites({
  preferences,
  isCurrent,
  ...props
}: Omit<React.ComponentProps<typeof AssetDetailsSheet>, 'favorite'> & Readonly<{
  preferences?: GeneralPreferenceController;
  isCurrent: () => boolean;
}>) {
  const snapshot = useSyncExternalStore(preferences?.subscribe ?? subscribeNothing, preferences?.getSnapshot ?? defaults);
  const [error, setError] = useState(false);
  const key = assetKey(props.asset);
  const network = props.account.networkId;
  return (
    <AssetDetailsSheet
      {...props}
      favorite={preferences ? {
        selected: favoriteAssetKeysForAccount(snapshot.accountFavoriteAssetKeys, props.account.id, network).includes(key),
        onToggle: () => {
          if (!props.active || !isCurrent()) return;
          try {
            preferences.update({
              accountFavoriteAssetKeys: toggleFavoriteAsset(
                preferences.getSnapshot().accountFavoriteAssetKeys, props.account.id, network, props.asset,
              ),
            });
            setError(false);
          } catch {
            setError(true);
          }
        },
        error,
      } : undefined}
    />
  );
}
