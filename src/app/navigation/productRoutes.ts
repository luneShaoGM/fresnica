import type { BalanceAsset } from '@capabilities/balance/types';
import type { RequestPaymentIntent } from '@capabilities/request/requestUri';

export type RootFlow = 'bootstrap' | 'onboarding' | 'locked' | 'main';

export type MainTab = 'home' | 'activity' | 'dapps' | 'settings';

export type ProductAction = 'send' | 'swap' | 'request';

export type ProductRoute =
  | 'home'
  | 'account-details'
  | 'add-account'
  | 'asset-details'
  | 'send-form'
  | 'send-review'
  | 'send-result'
  | 'request'
  | 'swap'
  | 'manage-assets'
  | 'activity'
  | 'operation-details'
  | 'dapps'
  | 'settings-home'
  | 'general-settings'
  | 'advanced-settings'
  | 'accounts-settings'
  | 'address-book'
  | 'security-settings'
  | 'network-settings'
  | 'language-settings'
  | 'about';

export type OnboardingRoute =
  | 'welcome'
  | 'create-wallet'
  | 'import-mnemonic'
  | 'import-secret'
  | 'watch-only'
  | 'set-app-passphrase'
  | 'backup-mnemonic'
  | 'confirm-backup'
  | 'resume-pending-backup';

export type ProductRouteParams = Readonly<{
  home: undefined;
  'account-details': Readonly<{ accountId: string }>;
  // Existing-wallet add account currently has no route payload; the screen
  // reads account creation inputs from local feature state.
  'add-account': undefined;
  // Public domain identity only. Current balance is reloaded by the destination.
  'asset-details': Readonly<{ accountId: string; networkId: string; asset: BalanceAsset }>;
  'send-form':
    | Readonly<{ accountId: string; initialAsset?: BalanceAsset; requestIntent?: never; requestPayerAddress?: never }>
    | Readonly<{ accountId: string; requestPayerAddress: string; requestIntent: RequestPaymentIntent; initialAsset?: never }>;
  // Review/result state stays in the Send flow. Exact XDR and reviewed
  // transaction data must not be transported as navigation parameters.
  'send-review': undefined;
  'send-result': undefined;
  request: Readonly<{ accountId: string; initialScan?: boolean; initialPaste?: boolean }>;
  swap: Readonly<{ accountId: string; selectSource?: boolean }>;
  'manage-assets': Readonly<{
    accountId: string;
    requestedAction?: Readonly<{ action: 'add' | 'remove'; code: string; issuer: string }>;
  }>;
  activity: undefined;
  'operation-details': Readonly<{ accountId: string; operationId: string }>;
  dapps: undefined;
  'settings-home': undefined;
  'general-settings': undefined;
  'advanced-settings': undefined;
  'accounts-settings': undefined;
  'address-book': undefined;
  'security-settings': undefined;
  'network-settings': undefined;
  'language-settings': undefined;
  about: undefined;
}>;

export const MAIN_TABS: readonly MainTab[] = ['home', 'activity', 'dapps', 'settings'];

export const PRODUCT_ACTIONS = ['swap'] as const;

export const PRODUCT_ROUTES: Readonly<Record<MainTab, readonly ProductRoute[]>> = {
  home: [
    'home',
    'add-account',
    'asset-details',
    'send-form',
    'send-review',
    'send-result',
    'request',
    'swap',
    'manage-assets',
  ],
  activity: ['activity', 'operation-details'],
  dapps: ['dapps'],
  settings: [
    'settings-home',
    'general-settings',
    'advanced-settings',
    'accounts-settings',
    'address-book',
    'account-details',
    'add-account',
    'security-settings',
    'network-settings',
    'language-settings',
    'about',
  ],
};
