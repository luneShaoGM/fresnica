import { createContext, useContext } from 'react';

type BackupCaptureLease = Readonly<{
  ready: Promise<boolean>;
  canShow(): Promise<boolean>;
  release(): void;
}>;

type BackupCaptureProtection = (onInterrupted: () => void) => BackupCaptureLease;

// Runtime wiring belongs to the app; Android disclosure fails closed without it.
export const BackupCaptureProtectionContext = createContext<BackupCaptureProtection | undefined>(undefined);
export const useBackupCaptureProtection = () => useContext(BackupCaptureProtectionContext);
