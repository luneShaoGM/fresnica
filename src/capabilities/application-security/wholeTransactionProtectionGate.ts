import type { AccountSignerRepository } from '../account/AccountSignerRepository';
import type { FresnicaSdkPort } from '../ports/FresnicaSdkPort';

export type WalletProtectionUpdateGate = Readonly<{
  runExclusive<T>(work: () => Promise<T>): Promise<T>;
}>;

// Native signing uses the same device protection domain across network sessions.
// Keep its lease until the SDK settles, even if the owning screen retires.
export function createWholeTransactionProtectionGate() {
  let rotating = false;
  let signing = 0;
  let authenticating = false;

  async function sign<T>(work: () => Promise<T>): Promise<T> {
    if (rotating) throw new Error('protection-busy');
    signing += 1;
    try {
      return await work();
    } finally {
      signing -= 1;
    }
  }

  async function authenticate<T>(work: () => Promise<T>): Promise<T> {
    if (authenticating) throw new Error('authentication-in-progress');
    authenticating = true;
    try {
      return await work();
    } finally {
      authenticating = false;
    }
  }

  return {
    async runExclusive<T>(work: () => Promise<T>): Promise<T> {
      if (rotating || signing !== 0) throw new Error('protection-busy');
      rotating = true;
      try {
        return await work();
      } finally {
        rotating = false;
      }
    },
    bind(sdk: FresnicaSdkPort, repository: Pick<AccountSignerRepository, 'listSigners'>): FresnicaSdkPort {
      const assertCurrentSigner = (input: Readonly<{ expectedSignerPublicKey: string; envelopeJson: string }>) => {
        if (
          !repository
            .listSigners()
            .some(
              signer =>
                signer.kind === 'protected-software' &&
                signer.publicKey === input.expectedSignerPublicKey &&
                signer.envelopeJson === input.envelopeJson,
            )
        )
          throw new Error('signing-protection-changed');
      };
      const guarded = <T extends Readonly<{ expectedSignerPublicKey: string; envelopeJson: string }>>(
        input: T,
        method: (value: T) => Promise<string>,
      ) =>
        sign(async () => {
          assertCurrentSigner(input);
          const signed = await method.call(sdk, input);
          assertCurrentSigner(input);
          return signed;
        });
      return new Proxy(sdk, {
        get(target, key) {
          if (key === 'signWithPassphrase') {
            return (input: Parameters<FresnicaSdkPort['signWithPassphrase']>[0]) =>
              guarded(input, target.signWithPassphrase);
          }
          if (key === 'signWithSystemAuth') {
            return (input: Parameters<FresnicaSdkPort['signWithSystemAuth']>[0]) =>
              authenticate(() => guarded(input, target.signWithSystemAuth));
          }
          const value: unknown = Reflect.get(target, key);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
    },
  };
}
