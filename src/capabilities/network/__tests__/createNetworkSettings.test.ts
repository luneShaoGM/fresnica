import { HORIZON_NODE_PROBE_TIMEOUT_MS } from '../NodeHealthMonitor';
import { NodeReadError } from '../NodeReadError';
import { createNetworkSettings } from '../createNetworkSettings';
import { DEFAULT_NETWORK_PREFERENCES, NETWORKS, type NetworkPreferences } from '../networkPreferences';
const main = 'stellar-mainnet';
const testnet = 'stellar-testnet';
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(yes => {
    resolve = yes;
  });
  return { promise, resolve };
}
function setup(developerMode = true, initial?: NetworkPreferences) {
  let saved = initial ?? { ...DEFAULT_NETWORK_PREFERENCES, developerMode };
  let foreground = true;
  const store = {
    load: () => saved,
    save: jest.fn((next: NetworkPreferences) => {
      saved = next;
    }),
  };
  const probe = jest.fn(
    async (_endpoint: string, _signal: AbortSignal): Promise<string> => NETWORKS[main].networkPassphrase,
  );
  const assertCanSwitch = jest.fn((_id: string) => {});
  const restart = jest.fn();
  const settings = createNetworkSettings({
    store,
    probe,
    assertCanSwitch,
    restart,
    isForeground: () => foreground,
  });
  return {
    settings,
    store,
    probe,
    restart,
    assertCanSwitch,
    saved: () => saved,
    background: () => {
      foreground = false;
      settings.cancel();
    },
  };
}
describe('confirmed node and network settings', () => {
  it('persists a wallet-wide icon privacy toggle without network restart and restores it after reopening', async () => {
    const s = setup(false);
    expect(s.settings.getSnapshot().preferences.externalTokenImagesEnabled).toBe(true);
    await s.settings.setExternalTokenImagesEnabled(false);
    expect(s.saved()).toMatchObject({ externalTokenImagesEnabled: false, tokenIconCacheEpoch: 1 });
    expect(s.restart).not.toHaveBeenCalled();
    const restored = setup(false, s.saved());
    expect(restored.settings.getSnapshot().preferences).toMatchObject({
      externalTokenImagesEnabled: false,
      tokenIconCacheEpoch: 1,
    });
    await s.settings.selectNode(main, NETWORKS[main].horizonUrl);
    expect(s.saved().externalTokenImagesEnabled).toBe(false);
    await restored.settings.setExternalTokenImagesEnabled(true);
    expect(restored.saved()).toMatchObject({ externalTokenImagesEnabled: true, tokenIconCacheEpoch: 1 });
    await restored.settings.setExternalTokenImagesEnabled(false);
    expect(restored.saved()).toMatchObject({ externalTokenImagesEnabled: false, tokenIconCacheEpoch: 2 });
    restored.settings.close();
    s.settings.close();
  });

  it('starts a new disk cache epoch when re-enabling a legacy opt-out', async () => {
    const s = setup(false, { ...DEFAULT_NETWORK_PREFERENCES, externalTokenImagesEnabled: false });
    await s.settings.setExternalTokenImagesEnabled(true);
    expect(s.saved()).toMatchObject({ externalTokenImagesEnabled: true, tokenIconCacheEpoch: 1 });
  });

  it('rotates only the dApp cache epoch on opt-out and legacy re-enable', async () => {
    const s = setup(false, { ...DEFAULT_NETWORK_PREFERENCES, tokenIconCacheEpoch: 5, accountAvatarCacheEpoch: 7 });
    await s.settings.setExternalDappLogosEnabled(false);
    expect(s.saved()).toMatchObject({
      externalDappLogosEnabled: false,
      dappLogoCacheEpoch: 1,
      tokenIconCacheEpoch: 5,
      accountAvatarCacheEpoch: 7,
    });
    const reopened = setup(false, s.saved());
    await reopened.settings.setExternalDappLogosEnabled(true);
    expect(reopened.saved()).toMatchObject({ externalDappLogosEnabled: true, dappLogoCacheEpoch: 1 });
    await reopened.settings.setExternalDappLogosEnabled(false);
    expect(reopened.saved()).toMatchObject({ externalDappLogosEnabled: false, dappLogoCacheEpoch: 2 });
    const legacy = setup(false, { ...DEFAULT_NETWORK_PREFERENCES, externalDappLogosEnabled: false });
    await legacy.settings.setExternalDappLogosEnabled(true);
    expect(legacy.saved()).toMatchObject({ externalDappLogosEnabled: true, dappLogoCacheEpoch: 1 });
    expect(s.restart).not.toHaveBeenCalled();
    expect(reopened.restart).not.toHaveBeenCalled();
    s.settings.close();
    reopened.settings.close();
    legacy.settings.close();
  });

  it('preserves icon privacy on preference write failure or background cancellation', async () => {
    const s = setup(false);
    s.store.save.mockImplementationOnce(() => {
      throw new Error('disk-full');
    });
    await expect(s.settings.setExternalTokenImagesEnabled(false)).rejects.toThrow('disk-full');
    expect(s.settings.getSnapshot().preferences.externalTokenImagesEnabled).toBe(true);
    expect(s.settings.getSnapshot().preferences.tokenIconCacheEpoch).toBeUndefined();
    expect(s.saved().externalTokenImagesEnabled).toBe(true);
    await s.settings.setExternalTokenImagesEnabled(false);
    expect(s.settings.getSnapshot().preferences.externalTokenImagesEnabled).toBe(false);
    s.background();
    await expect(s.settings.setExternalTokenImagesEnabled(true)).rejects.toThrow('operation-cancelled');
    expect(s.saved().externalTokenImagesEnabled).toBe(false);
  });

  it('enables by explicit request without wallet authorization and preserves preferences on write failure', async () => {
    const s = setup(false);
    await expect(s.settings.addNode(testnet, 'https://a.test')).rejects.toThrow('developer-mode-required');
    s.store.save.mockImplementationOnce(() => {
      throw new Error('disk-full');
    });
    await expect(s.settings.enableDeveloperMode()).rejects.toThrow('disk-full');
    expect(s.settings.getSnapshot().preferences.developerMode).toBe(false);
    expect(s.saved().developerMode).toBe(false);
    await s.settings.enableDeveloperMode();
    expect(s.saved().developerMode).toBe(true);
    expect(s.saved().networkId).toBe(main);
    expect(s.probe).not.toHaveBeenCalled();
    expect(s.restart).not.toHaveBeenCalled();
  });
  it('rejects duplicate mode confirmations and enabling in background or after close', async () => {
    const s = setup(false);
    const work = s.settings.enableDeveloperMode();
    await expect(s.settings.enableDeveloperMode()).rejects.toThrow('network-settings-busy');
    await work;
    s.background();
    await expect(s.settings.enableDeveloperMode()).rejects.toThrow('operation-cancelled');
    const closed = setup(false);
    closed.settings.close();
    await expect(closed.settings.enableDeveloperMode()).rejects.toThrow('operation-cancelled');
    expect(closed.store.save).not.toHaveBeenCalled();
  });
  it('keeps a retained partition restricted and verifies its node before selection', async () => {
    const s = setup(false, {
      ...DEFAULT_NETWORK_PREFERENCES,
      retainedTestnet: true,
      selectionConfirmed: false,
      customNodes: { ...DEFAULT_NETWORK_PREFERENCES.customNodes, 'stellar-testnet': ['https://saved-custom.test'] },
    });
    await expect(s.settings.selectNode(testnet, 'https://saved-custom.test')).rejects.toThrow(
      'developer-mode-required',
    );
    await expect(s.settings.selectNode(testnet, NETWORKS[testnet].horizonUrl)).rejects.toThrow('wrong-network');
    expect(s.store.save).not.toHaveBeenCalled();
    s.probe.mockResolvedValueOnce(NETWORKS[testnet].networkPassphrase);
    await s.settings.selectNode(testnet, NETWORKS[testnet].horizonUrl);
    expect(s.saved()).toMatchObject({
      developerMode: false,
      retainedTestnet: true,
      selectionConfirmed: true,
      networkId: testnet,
    });
    await expect(s.settings.addNode(testnet, 'https://new.test')).rejects.toThrow('developer-mode-required');
    await expect(s.settings.removeNode(testnet, 'https://saved-custom.test')).rejects.toThrow(
      'developer-mode-required',
    );
    await s.settings.selectNode(main, NETWORKS[main].horizonUrl);
    expect(s.saved().retainedTestnet).toBe(true);
  });
  it('adds and selects a verified Mainnet node without Developer Mode', async () => {
    const s = setup(false);
    await s.settings.addNode(main, 'https://a.test');
    expect(s.saved().developerMode).toBe(false);
    expect(s.saved().customNodes[main]).toEqual(['https://a.test']);
    await s.settings.selectNode(main, 'https://a.test');
    expect(s.saved().endpoints[main]).toBe('https://a.test');
    await s.settings.removeNode(main, 'https://a.test');
    expect(s.saved().customNodes[main]).toEqual([]);
  });
  it('adds only a verified unique node without silently selecting it', async () => {
    const s = setup();
    await s.settings.addNode(main, ' https://node.test/ ');
    expect(s.saved().customNodes[main]).toEqual(['https://node.test']);
    expect(s.saved().endpoints[main]).toBe(NETWORKS[main].horizonUrl);
    await expect(s.settings.addNode(main, 'https://node.test')).rejects.toThrow('duplicate-node');
    expect(s.probe).toHaveBeenCalledTimes(1);
    expect(s.restart).not.toHaveBeenCalled();
  });
  it('does not add or select a wrong-network endpoint and allows a new explicit retry', async () => {
    const s = setup();
    s.probe.mockResolvedValueOnce(NETWORKS[testnet].networkPassphrase);
    await expect(s.settings.addNode(main, 'https://wrong.test')).rejects.toThrow('wrong-network');
    expect(s.store.save).not.toHaveBeenCalled();
    await s.settings.addNode(main, 'https://right.test');
    const before = s.saved();
    s.probe.mockResolvedValueOnce(NETWORKS[testnet].networkPassphrase);
    await expect(s.settings.selectNode(main, 'https://right.test')).rejects.toThrow('wrong-network');
    expect(s.saved()).toBe(before);
    expect(s.restart).not.toHaveBeenCalled();
  });
  it('persists the verified identity before restart and keeps state atomic on storage failure', async () => {
    const s = setup();
    await s.settings.addNode(main, 'https://custom.test');
    const before = s.settings.getSnapshot().preferences;
    s.store.save.mockImplementationOnce(() => {
      throw new Error('disk-full');
    });
    await expect(s.settings.selectNode(main, 'https://custom.test')).rejects.toThrow('disk-full');
    expect(s.settings.getSnapshot().preferences).toBe(before);
    expect(s.restart).not.toHaveBeenCalled();
    s.probe.mockResolvedValueOnce(NETWORKS[testnet].networkPassphrase);
    s.restart.mockImplementationOnce(() => {
      expect(s.saved().networkId).toBe(testnet);
    });
    await s.settings.selectNode(testnet, NETWORKS[testnet].horizonUrl);
    expect(s.restart).toHaveBeenCalledTimes(1);
  });
  it('replaces an unselected custom node in-place with one write after validating the network', async () => {
    const old = 'https://old.test';
    const next = 'https://new.test/horizon';
    const other = 'https://other.test';
    const s = setup(true, {
      ...DEFAULT_NETWORK_PREFERENCES,
      developerMode: true,
      customNodes: { ...DEFAULT_NETWORK_PREFERENCES.customNodes, [main]: [other, old] },
    });
    const verification = deferred<string>();
    s.probe.mockReturnValueOnce(verification.promise);
    const editing = s.settings.editNode(main, old, next);
    expect(s.settings.getSnapshot().busy).toBe(true);
    expect(s.saved().customNodes[main]).toEqual([other, old]);
    expect(s.store.save).not.toHaveBeenCalled();
    verification.resolve(NETWORKS[main].networkPassphrase);
    await editing;
    expect(s.store.save).toHaveBeenCalledTimes(1);
    expect(s.saved().customNodes[main]).toEqual([other, next]);
    expect(s.saved().endpoints).toEqual(DEFAULT_NETWORK_PREFERENCES.endpoints);
    expect(s.restart).not.toHaveBeenCalled();
  });

  it('refuses edits of built-ins, saved defaults, and duplicates without probing or persisting', async () => {
    const selected = 'https://selected.test';
    const other = 'https://other.test';
    const builtIn = NETWORKS[main].horizonUrl;
    const s = setup(true, {
      ...DEFAULT_NETWORK_PREFERENCES,
      developerMode: true,
      customNodes: { ...DEFAULT_NETWORK_PREFERENCES.customNodes, [main]: [selected, other], [testnet]: [selected] },
      endpoints: { ...DEFAULT_NETWORK_PREFERENCES.endpoints, [main]: selected, [testnet]: selected },
    });
    await expect(s.settings.editNode(main, builtIn, other)).rejects.toThrow('built-in-node');
    await expect(s.settings.editNode(main, selected, other)).rejects.toThrow('selected-node-protected');
    await expect(s.settings.editNode(testnet, selected, other)).rejects.toThrow('selected-node-protected');
    await expect(s.settings.editNode(main, other, builtIn)).rejects.toThrow('duplicate-node');
    await expect(s.settings.editNode(main, other, selected)).rejects.toThrow('duplicate-node');
    expect(s.probe).not.toHaveBeenCalled();
    expect(s.store.save).not.toHaveBeenCalled();
  });

  it('leaves the prior custom node untouched on wrong-network, failed persistence or cancellation', async () => {
    const old = 'https://old.test';
    const next = 'https://new.test';
    const s = setup(false, {
      ...DEFAULT_NETWORK_PREFERENCES,
      customNodes: { ...DEFAULT_NETWORK_PREFERENCES.customNodes, [main]: [old] },
    });
    s.probe.mockResolvedValueOnce(NETWORKS[testnet].networkPassphrase);
    await expect(s.settings.editNode(main, old, next)).rejects.toThrow('wrong-network');
    expect(s.store.save).not.toHaveBeenCalled();
    s.store.save.mockImplementationOnce(() => { throw new Error('disk-full'); });
    await expect(s.settings.editNode(main, old, next)).rejects.toThrow('disk-full');
    expect(s.saved().customNodes[main]).toEqual([old]);
    expect(s.settings.getSnapshot().preferences.customNodes[main]).toEqual([old]);

    s.store.save.mockClear();
    const verification = deferred<string>();
    s.probe.mockReturnValueOnce(verification.promise);
    const pending = s.settings.editNode(main, old, next);
    s.settings.cancel();
    verification.resolve(NETWORKS[main].networkPassphrase);
    await expect(pending).rejects.toThrow('operation-cancelled');
    expect(s.store.save).not.toHaveBeenCalled();
    expect(s.saved().customNodes[main]).toEqual([old]);
    expect(s.restart).not.toHaveBeenCalled();
  });

  it('protects the built-in node and verifies fallback before atomically deleting the selected custom node', async () => {
    const s = setup();
    await s.settings.addNode(main, 'https://custom.test');
    await s.settings.selectNode(main, 'https://custom.test');
    await expect(s.settings.removeNode(main, NETWORKS[main].horizonUrl)).rejects.toThrow('built-in-node');
    const before = s.saved();
    s.probe.mockRejectedValueOnce(new Error('offline'));
    await expect(s.settings.removeNode(main, 'https://custom.test')).rejects.toThrow('node-unavailable');
    expect(s.saved()).toBe(before);
    await s.settings.removeNode(main, 'https://custom.test');
    expect(s.saved().endpoints[main]).toBe(NETWORKS[main].horizonUrl);
    expect(s.saved().customNodes[main]).toEqual([]);
  });
  it('requires verified Mainnet and an idle session before disabling, with no partial preference writes', async () => {
    const s = setup(true, { ...DEFAULT_NETWORK_PREFERENCES, developerMode: true, networkId: testnet });
    s.probe.mockRejectedValueOnce(new Error('offline'));
    await expect(s.settings.disableDeveloperMode()).rejects.toThrow('node-unavailable');
    expect(s.saved().developerMode).toBe(true);
    s.assertCanSwitch.mockImplementationOnce(() => {
      throw new Error('pending-submission');
    });
    await expect(s.settings.disableDeveloperMode()).rejects.toThrow('pending-submission');
    expect(s.store.save).not.toHaveBeenCalled();
    await s.settings.disableDeveloperMode();
    expect(s.saved()).toMatchObject({ developerMode: false, networkId: main });
    expect(s.saved().endpoints[main]).toBe(NETWORKS[main].horizonUrl);
    expect(s.restart).toHaveBeenCalledTimes(1);
  });
  it('rechecks session eligibility after probing to close an operation-start race', async () => {
    const s = setup();
    const probe = deferred<string>();
    s.probe.mockReturnValueOnce(probe.promise);
    const work = s.settings.selectNode(testnet, NETWORKS[testnet].horizonUrl);
    s.assertCanSwitch.mockImplementationOnce(() => {
      throw new Error('network-session-busy');
    });
    probe.resolve(NETWORKS[testnet].networkPassphrase);
    await expect(work).rejects.toThrow('network-session-busy');
    expect(s.store.save).not.toHaveBeenCalled();
  });
  it('cancels a non-cooperative probe, ignores its late response and permits an explicit retry', async () => {
    const s = setup();
    const probe = deferred<string>();
    s.probe.mockReturnValueOnce(probe.promise);
    const work = s.settings.addNode(main, 'https://late.test');
    s.settings.cancel();
    await expect(work).rejects.toThrow('operation-cancelled');
    probe.resolve(NETWORKS[main].networkPassphrase);
    await Promise.resolve();
    expect(s.store.save).not.toHaveBeenCalled();
    await s.settings.addNode(main, 'https://retry.test');
    expect(s.saved().customNodes[main]).toEqual(['https://retry.test']);
  });
  it('honors a node Retry-After across repeated manual tests', async () => {
    jest.useFakeTimers();
    try {
      const s = setup();
      s.probe.mockRejectedValueOnce(new NodeReadError('rate-limited', 60000));
      await s.settings.testNode(main, NETWORKS[main].horizonUrl);
      await s.settings.testNode(main, NETWORKS[main].horizonUrl);
      expect(s.probe).toHaveBeenCalledTimes(1);
      jest.advanceTimersByTime(60000);
      await expect(s.settings.testNode(main, NETWORKS[main].horizonUrl)).resolves.toMatchObject({
        status: 'reachable',
      });
      expect(s.probe).toHaveBeenCalledTimes(2);
    } finally {
      jest.useRealTimers();
    }
  });
  it('enforces the probe deadline and publishes safe test results without changing connectivity', async () => {
    jest.useFakeTimers();
    try {
      const s = setup();
      const probe = deferred<string>();
      s.probe.mockReturnValueOnce(probe.promise);
      const work = s.settings.testNode(main, NETWORKS[main].horizonUrl);
      jest.advanceTimersByTime(HORIZON_NODE_PROBE_TIMEOUT_MS);
      await expect(work).resolves.toMatchObject({ status: 'unavailable' });
      expect(s.probe.mock.calls[0]?.[1].aborted).toBe(true);
      expect(s.store.save).not.toHaveBeenCalled();
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });
});

it('keeps independent avatar consent unchanged on failed persistence and restores explicit choices', async () => {
  const s = setup(false);
  expect(s.settings.getSnapshot().preferences.externalAccountAvatarsEnabled).not.toBe(true);
  s.store.save.mockImplementationOnce(() => {
    throw new Error('disk-full');
  });
  await expect(s.settings.setExternalAccountAvatarsEnabled(true, true)).rejects.toThrow('disk-full');
  expect(s.settings.getSnapshot().preferences.externalAccountAvatarsEnabled).not.toBe(true);
  await s.settings.setExternalAccountAvatarsEnabled(true, true);
  const restored = setup(false, s.saved());
  expect(restored.settings.getSnapshot().preferences.externalAccountAvatarsEnabled).toBe(true);
  s.store.save.mockImplementationOnce(() => {
    throw new Error('disk-full');
  });
  await expect(s.settings.setExternalAccountAvatarsEnabled(false)).rejects.toThrow('disk-full');
  expect(s.settings.getSnapshot().preferences.externalAccountAvatarsEnabled).toBe(true);
  expect(s.restart).not.toHaveBeenCalled();
  await s.settings.setExternalAccountAvatarsEnabled(false);
  expect(s.saved().externalAccountAvatarsEnabled).toBe(false);
  expect(s.saved().externalTokenImagesEnabled).toBe(true);
  expect(s.saved().accountAvatarCacheEpoch).toBe(1);
  restored.settings.close();
  s.settings.close();
});

it('requires a fresh disclosure before first enable and does not write on cancellation', async () => {
  const s = setup(false);
  await expect(s.settings.setExternalAccountAvatarsEnabled(true)).rejects.toThrow('account-avatar-consent-required');
  expect(s.saved().externalAccountAvatarsEnabled).not.toBe(true);
  await s.settings.setExternalAccountAvatarsEnabled(true, true);
  expect(s.saved()).toMatchObject({ externalAccountAvatarsEnabled: true, externalAccountAvatarsConsentVersion: 2 });
  await s.settings.setExternalAccountAvatarsEnabled(false);
  await s.settings.setExternalAccountAvatarsEnabled(true);
  expect(s.saved().externalAccountAvatarsEnabled).toBe(true);
  s.settings.close();
});
