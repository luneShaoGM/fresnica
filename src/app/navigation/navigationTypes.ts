import type { RequestCameraPermissionState } from '@capabilities/request/RequestIngressPort';
import type { QrImportResumeMode } from './cameraPermissionResume';
import type { NavigatorScreenParams } from '@react-navigation/native';

import type { MainTab, ProductRouteParams } from './productRoutes';

export type RootStackParamList = {
  bootstrap: undefined;
  'network-setup': undefined;
  onboarding: undefined;
  locked: undefined;
  main: undefined;
  'request-deep-link': undefined;
};

export type HomeStackParamList = {
  orders: { accountId: string };
  home: ProductRouteParams['home'];
  'add-account': { resumeWatchOnly?: true; resumeImportMode?: QrImportResumeMode } | undefined;
  'asset-details': ProductRouteParams['asset-details'];
  'send-form': ProductRouteParams['send-form'] & { resumeReview?: true; resumeRecipient?: true };
  swap: ProductRouteParams['swap'];
  request: ProductRouteParams['request'] & { resumeScanPermission?: RequestCameraPermissionState };
  'manage-assets': ProductRouteParams['manage-assets'];
};

export type ActivityStackParamList = {
  activity: ProductRouteParams['activity'];
  'operation-details': ProductRouteParams['operation-details'];
};

export type FexReturnTab = Exclude<MainTab, 'dapps'>;

export type DAppsStackParamList = {
  dapps: { scannedUrl?: string; openFex?: true; confirmFex?: true; fexReturnTab?: FexReturnTab } | undefined;
  'dapp-browser': { url: string; fromFexShortcut?: true; resumed?: true; fexReturnTab?: FexReturnTab };
};

export type SettingsStackParamList = {
  'settings-home': ProductRouteParams['settings-home'];
  'general-settings': ProductRouteParams['general-settings'];
  'advanced-settings': ProductRouteParams['advanced-settings'];
  'accounts-settings': ProductRouteParams['accounts-settings'];
  'account-details': ProductRouteParams['account-details'];
  'complete-account-backup': { accountId: string };
  'upgrade-watch-only': { id: string; address: string; networkId: string };
  'add-account': { resumeWatchOnly?: true; resumeImportMode?: QrImportResumeMode } | undefined;
  'security-settings': ProductRouteParams['security-settings'];
  'recovery-material': { accountId: string };
  'change-passphrase': undefined;
  'privacy-settings': undefined;
  'connected-dapps': undefined;
  'address-book': { resumeAddContact?: true } | undefined;
  'network-settings': ProductRouteParams['network-settings'];
  'language-settings': ProductRouteParams['language-settings'];
  'theme-settings': undefined;
  'image-theme-settings': undefined;
  'session-logs': undefined;
  terms: undefined;
  'support-unavailable': undefined;
  about: ProductRouteParams['about'];
};

export type MainTabParamList = {
  home: NavigatorScreenParams<HomeStackParamList> | undefined;
  activity: NavigatorScreenParams<ActivityStackParamList> | undefined;
  dapps: NavigatorScreenParams<DAppsStackParamList> | undefined;
  settings: NavigatorScreenParams<SettingsStackParamList> | undefined;
};
