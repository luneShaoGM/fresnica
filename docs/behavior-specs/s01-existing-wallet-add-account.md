# S01 Existing-wallet Add Account behavior

Status: frozen for Stage 4 implementation on 2026-09-16.

This is a clean-room product behavior specification. It is derived from Fresnica Account/Signer/Application Security contracts and the approved Mobile product policy; donor implementation is not an authority.

## Scope

This specification applies only after the wallet already contains at least one Account record. It governs:

- Create new wallet;
- Import recovery phrase;
- Import Stellar `S...` secret;
- derive another HD account from an existing mnemonic-backed signer;
- existing watch-only Add Account remains available.

Create, Import and HD derivation are separate implementation/acceptance slices. This document freezes their shared policy before product code is added.

Reveal/Export, passphrase rotation, generic app-session unlock, hardware wallets, S05 Home aggregation and unrelated security work are out of scope.

## App Passphrase authority

The App Passphrase is never stored as a separate verifier in JavaScript or Realm. Fresnica protected signer envelopes remain the verification authority.
If there are no protected software signers, Create/Import establishes the first App Passphrase. The existing new-passphrase policy applies and confirmation must match before Native generation/protection is called.

If protected software signers already exist, Create/Import requires the current App Passphrase. Before any account/signer/default write, Mobile must verify every unique protected signer verification target through canonical `verifyProtectedSignerPassphrase`.

A verification target is unique by the pair `(signerPublicKey, envelopeJson)`. This deliberately does not deduplicate by envelope alone: an envelope bound to two different expected signer identities must still expose an identity mismatch and fail closed.

A protected-software signer without a usable envelope is invalid local security state. Existing-wallet Create/Import must fail before generation/protection or persistence.

Any false verification result or Native verification error fails the operation with zero product writes. No signer is generated/protected, no Account/Signer/default state changes, and System Auth enrollment is not modified.

### 2026-11-24 provisioning lifetime clarification

Create, Secret/Mnemonic Import and HD provisioning share a repository-scoped
operation owner across route replacement. Acquire ownership before deciding
whether this wallet needs its first App Passphrase or verification of existing
protected targets, and retain it through native work and persistence. A new
screen or different entry method cannot reuse an earlier empty-inventory
decision while another protected operation is unsettled.

Waiting callers do not automatically resume generation/protection or inherit
another operation's inputs/results. After settlement, retry is explicit and
uses the current inventory and existing policy. First-run entry points obey
the same inventory rule if another retired operation has already populated
the wallet. Credential-relevant target changes while asynchronous work runs
invalidate the operation before persistence; account labels and unrelated
display metadata are not credential authority.

Settlement notification contains no secret or previous result. An idle
replacement screen may refresh public account/recovery identity, but must not
perform the retired screen's selection/navigation. The active successful
owner still completes its existing callback once. This clarifies the existing
single App Passphrase invariant; it adds no verifier, SDK authority or schema.

## Duplicate account policy

Account identity remains `(networkId, address)`.

- Same network + same watch-only account + imported matching signer: upgrade that Account in place by attaching the signer; do not create a duplicate Account.
- Same network + same account that already has protected signing authority: report already present and create no duplicate record.
- Same public address on a different network: an independent Account record is allowed. Existing signer sharing may follow the repository's reference rules when the signer material is genuinely the same.
- Create normally produces a new identity. If generated identity nevertheless collides on the same network, repository atomic duplicate protection wins and no orphan signer/default mutation is allowed.

Import-specific duplicate upgrade behavior is implemented in the Import slice, not the Create slice.
## Current/default selection policy

A successful new protected account must become both the current account and the network-scoped default account.

Create starts with a transient mnemonic draft. Successful verification atomically saves the exact protected account as verified and selects it as default. After the recovery phrase is displayed, first-wallet Create and later Create both offer Verify later with a recovery-risk warning. This saves the exact protected account with a durable `deferred` backup state and uses it without another prompt. In an existing wallet, it also selects the new account as the network-scoped default. Verification behavior is specified in `s01-mnemonic-backup-verification.md`.

If passphrase verification, generation, persistence, mnemonic backup verification/completion, or default persistence fails, Mobile must not switch the current account and must not replace the previous default preference. A created account may remain only in the explicitly allowed partial-success states described below.

Leaving or restarting before a draft is saved drops both transient choices. A deferred account participates in the normal selection, receiving, transaction, dApp and signer enrollment paths, with the same existing authorization and account rules. Its own Settings and Home picker rows show a small Backup pending badge; Home's summary displays the badge only for the current account. Settings → Accounts → account details can complete that account's backup with a fresh wallet passphrase. Completing backup removes only its own warning, without changing current/default. Local key removal is unavailable until that account verifies its backup.

A persisted, unambiguous test-build `pending` account in a usable wallet can be selected normally from the Home picker. Selection marks the stored backup as deferred, never as verified, and opens no credential or backup page. That transition and the wallet default commit in one transaction. If selection fails, the old default stays current and the draft remains pending and unavailable to product and signing repositories, including after restart. Settings is the explicit entry for completion, which still requires the wallet passphrase. An unsaved or unmatched draft cannot be selected. A legacy first-wallet `pending` draft still blocks startup until explicitly verified or safely discarded. Hiding, deleting, or converting the last eligible visible signing account to watch-only is blocked while a legacy pending draft would otherwise force backup at startup. A visible watch-only or contract account does not satisfy this guard. Entering Create does not reopen an older draft as if it were a new account. In a usable wallet, an older draft remains intact and does not block new creation. The backup state is stored in the existing Realm string column; older builds that do not recognize `deferred` must not reopen the upgraded wallet.

Returning from an unsaved draft requires no deletion or extra passphrase. Only a previously persisted first-wallet draft that blocks startup exposes a separate irreversible, passphrase-confirmed Delete saved draft action under Back. It requires fresh authoritative inactive-address checks on Mainnet and Testnet; active, unavailable, or mismatched responses fail closed. That check cannot rule out all pending incoming payments, claimable balances, or contract assets. The warning tells the user not to discard if they shared or used the address or phrase outside Fresnica. Only the exact still-pending sole signer/account relationship is removed, preserving other accounts and signers; a known unresolved submission blocks the atomic Realm deletion. Any historical native registration is removed only for the same public key, never for another signer or the whole wallet. Existing pending-backup guards for changing networks and rotating the App Passphrase are unchanged. Backup secrets are cleared on navigation/background and no mnemonic is revealed to authorize discard.

## System Auth ordering and repair

System Auth is optional signing convenience, not the source of Account/Signer durability.

When a System Auth domain already exists:

1. verify/establish App Passphrase policy first;
2. atomically persist Account + protected Signer + reference;
3. only then register the new signer into the existing System Auth domain;
4. registration failure must not roll back the durable Account/Signer;
5. the product must expose the resulting unenrolled signer as an explicit, retryable Security repair state.

When no System Auth domain exists, Existing-wallet Create/Import must not initialize one implicitly. The user can enable it later from Security settings.
Security repair is derived from real Native enrollment status (`domainInitialized` with fewer enrolled protected signers than protected signers). Do not add a second JavaScript/Realm security truth solely for this flow.

## Create vertical slice

Required production flow:

`Existing wallet → Add Account → Create new wallet → verify/establish App Passphrase → automatically prepare temporary recovery phrases → verify the displayed phrase → atomically save selected Account+Signer → complete backup → persist network default → refresh → new account current`

The optional account label precedes wallet password setup or verification. Once authorized, the backup screen opens with 24 English words selected. English, Simplified Chinese, and Traditional Chinese each have an independent 24- and 12-word draft prepared for that foreground session. Switching language or length reuses the exact draft for that choice without another password prompt. The same controls and the explicit Verify later option apply to first-wallet creation; restoration of Chinese phrases uses the matching SDK language. Regenerating replaces only the displayed choice after re-entering the wallet password. Preparing, switching, and regenerating do not write account records. No plaintext phrase or password is stored. Leaving or backgrounding clears the temporary presentation. Import and legacy backup recovery are unchanged. The native SDK owns generation and encryption.

Acceptance requirements:

- wrong current App Passphrase: zero writes;
- cancel before saving or explicitly deferring: zero writes;
- all existing unique protected verification targets are checked before `generateMnemonic`;
- the one selected Account + Signer are written atomically as `confirmed` after verification or as `deferred` after explicit eligible deferral;
- persistence failure does not change current/default and leaves no orphan signer;
- restart drops unsaved choices and retains any saved confirmed or deferred account and its committed default; legacy persisted pending recovery and abandonment remain available under the existing guards;
- successful mnemonic backup verification and completion precede default/current switch;
- default write failure leaves the previous current/default unchanged and remains retryable without fabricating success;
- existing System Auth domain registers the new signer only after persistence;
- System Auth registration failure preserves the account and leaves an observable Security repair/retry state;
- restart after successful completion restores the new account from the network default.

## Import and HD follow-up boundaries

Import mnemonic / `S...` secret reuses the same passphrase verification policy and duplicate policy, but imported recovery material does not create a new pending-backup requirement because the user already possesses it.

HD additional-account must use canonical `deriveMnemonicSigner`; it must not reveal mnemonic material to JavaScript and must not present a newly generated mnemonic as derivation from an existing source. Source-signer selection, derivation index/path policy and duplicate-index handling are frozen in the dedicated HD slice.

S01 remains `L3 partial` until Create, Import, HD and dual-platform aggregate acceptance are separately completed. This specification alone does not promote maturity.
