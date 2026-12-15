import { useCallback, useRef, useState } from 'react';

import type { NewMnemonicOption } from '@capabilities/account/newMnemonicLength';
import {
  refreshGeneratedMnemonicDraft,
  type GeneratedMnemonicDraft,
  type GeneratedMnemonicDrafts,
  type ProvisionAccountDependencies,
} from '@capabilities/account/provisionAccount';
import type { useSensitiveFlowLifetime } from './useSensitiveFlowLifetime';

// Only the foreground route owns these temporary phrases. None belong in
// React render state, navigation, logs, or persistence.
export function useMnemonicDraftChoices() {
  const choices = useRef<GeneratedMnemonicDrafts | undefined>(undefined);
  const [ready, setReady] = useState(false);
  const clear = useCallback((updateUi: boolean) => {
    choices.current = undefined;
    if (updateUi) setReady(false);
  }, []);
  const load = useCallback((next: GeneratedMnemonicDrafts) => {
    choices.current = next;
    setReady(true);
  }, []);
  const read = useCallback(({ language, count }: NewMnemonicOption) => choices.current?.[language][count], []);
  const readPhrase = useCallback((option: NewMnemonicOption) => read(option)?.mnemonic, [read]);
  function replace(
    { language, count }: NewMnemonicOption,
    before: GeneratedMnemonicDraft,
    next: GeneratedMnemonicDraft,
  ) {
    const current = choices.current;
    if (current?.[language][count] !== before) return false;
    choices.current = { ...current, [language]: { ...current[language], [count]: next } };
    return true;
  }
  async function refresh(
    dependencies: ProvisionAccountDependencies,
    lifetime: Pick<ReturnType<typeof useSensitiveFlowLifetime>, 'begin' | 'isCurrent' | 'finish'>,
    option: NewMnemonicOption,
    appPassphrase: string,
  ): Promise<boolean> {
    const previous = read(option);
    if (!previous) return false;
    const request = lifetime.begin();
    if (!request) return false;
    try {
      const next = await refreshGeneratedMnemonicDraft(dependencies, previous, appPassphrase, () => {
        if (!lifetime.isCurrent(request) || read(option) !== previous) throw new Error('user-cancel');
      });
      return lifetime.isCurrent(request) && replace(option, previous, next);
    } catch {
      return false;
    } finally {
      lifetime.finish(request);
    }
  }
  return { ready, clear, load, read, readPhrase, refresh };
}
