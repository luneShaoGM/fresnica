# S01 Existing-wallet Import behavior

Status: frozen for Stage 4 implementation on 2026-09-17.

This specification narrows `s01-existing-wallet-add-account.md` to the Existing-wallet Import slice. It covers only:

- Import recovery phrase;
- Import Stellar `S...` secret.

Create, HD additional-account, Reveal/Export, passphrase rotation, generic session unlock, hardware wallets and S05 aggregation are out of scope.

## Shared App Passphrase policy

If any protected-software signer already exists, Import must verify every unique `(signerPublicKey, envelopeJson)` target through canonical `verifyProtectedSignerPassphrase` before protecting imported material or performing any product write.

Any false result, missing usable envelope or Native verification error fails the whole operation. Account, Signer, reference, default preference and System Auth enrollment must remain unchanged.

If no protected-software signer exists, the Import establishes the first App Passphrase using the existing new-protection strength and confirmation policy.

The App Passphrase is never persisted or logged by Mobile.
## Imported recovery semantics

Mnemonic Import forwards the entered mnemonic, mnemonic passphrase, derivation index and optional language to canonical `protectMnemonic`. Those recovery attributes remain Fresnica envelope-owned; Mobile must not duplicate plaintext mnemonic/passphrase metadata in Realm.

Secret Import forwards the Stellar secret only to canonical `protectSecret`.

Imported recovery material is already user-held, so imported signers use `backupState=not-required`. Import never enters generated-mnemonic pending-backup recovery.

Mnemonic, Stellar secret, App Passphrase and protected envelope JSON must not be placed in navigation params, diagnostics, analytics, user-facing errors or default-account metadata.

Cancellation before submission performs no Native protection and no product writes.

## Same-network identity policy

Account identity remains `(networkId, address)`.

After canonical protection returns the signer public key, Import resolves an existing Account with that identity before persistence.

- No existing Account: atomically create Account + protected Signer + reference.
- Existing visible watch-only Account: atomically create the protected Signer + reference against that existing Account. Preserve the Account id, label, sort order, hidden flag, timestamps and other Account metadata; do not create a duplicate Account.
- Existing Account with any signer reference: fail with stable `account-already-exists`; do not create or attach another signer in this slice.
- Existing hidden watch-only Account: fail with stable `account-not-selectable`; the user must restore it through the existing S02 flow before importing signing authority. Import must not implicitly unhide an Account.

A same public key on another network is an independent Account identity. Signer record reuse is not introduced by this slice; existing repository reference rules remain authoritative.
## Atomic persistence and selection

The repository must expose one atomic operation for the watch-only upgrade: create the Signer and Account-Signer reference in one transaction. A failure must leave neither record/reference partially persisted.

New-account Import continues to use the existing atomic Account + Signer + reference operation.

After durable persistence, Import attempts existing-domain System Auth registration. Missing System Auth does not initialize a domain. Registration/status failure preserves the imported account/signer and returns `repair-required`.

Only after persistence and System Auth handling does the product persist the imported Account as the network default and update current selection.

Default preference failure must not switch the in-memory current account. The durable import/upgrade may remain, but the product reports failure and leaves the previous current/default authoritative so selection can be retried explicitly.

Realm persistence failure, duplicate rejection, invalid recovery material, wrong App Passphrase or cancellation must not change current/default.

## Product flow

`Existing wallet -> Add Account -> Import recovery phrase | Import Stellar secret -> verify/establish App Passphrase -> canonical protect -> resolve duplicate/watch-only upgrade -> atomic persistence -> optional existing-domain System Auth registration -> persist network default -> imported Account current`

Import mnemonic fields are mnemonic, optional mnemonic passphrase, derivation index and optional language. Import secret accepts only Stellar `S...` material.

Home and Settings Add Account also accept local camera QR input for these two fields. Scan only bounded raw recovery words or a checksum-valid Stellar secret; do not open URLs, decode payment requests, read the clipboard or write the payload to navigation, telemetry or storage. A successful scan fills the corresponding field without opening the passphrase prompt or importing. The private-key field is masked on fill. The existing Native recovery parser and App Passphrase policy remain authoritative, including language and mnemonic checksum validation. Retiring the form on cancel, route blur or App background prevents further scan callbacks and clears existing sensitive material; See the scoped Android permission return below.

No imported path displays a backup phrase after success and no imported path creates pending-backup state.
## Explicit watch-only upgrade from Account Details

From **Settings → Accounts → Account Details → Add signing key**, a visible
watch-only Classic `G...` account in the current network context can add a
recovery phrase or Stellar secret. Unlike general Add Account import, this
route shows and binds the original full public address, local account ID and
network context. It calls Native protect with that exact address as the
expected signer public key and rechecks the returned identity and original
record before a single atomic Signer + reference write. A mismatch or a
retired flow does not attach anything or fall back to creating an account.

The flow reuses the shared App Passphrase policy above, retains the account's
local metadata and associated data, and leaves the current/default account
selection unchanged. It performs no ledger write, does not enroll system
authentication automatically, and does not claim to change a ledger's signer
thresholds. Hidden accounts must be restored before upgrading; contracts and
accounts that already have a signer are not eligible.

## Acceptance requirements

- wrong current App Passphrase: all unique protected verification targets are attempted; zero Import writes;
- new App Passphrase confirmation mismatch/weak passphrase: no protection and zero writes;
- invalid mnemonic/secret: zero Account/Signer/reference/default/System Auth writes;
- watch-only upgrade preserves the original Account record and creates exactly one Signer/reference atomically;
- same-network non-watch-only duplicate returns `account-already-exists` with no duplicate Signer/reference;
- hidden watch-only duplicate returns `account-not-selectable` with no implicit visibility change;
- mnemonic protection receives language, mnemonic passphrase and derivation index unchanged;
- imported signers persist `backupState=not-required`;
- Realm write failure leaves no partial Signer/reference and does not change current/default;
- System Auth status/registration occurs only after durable persistence; failure returns `repair-required` without rollback;
- successful Import persists network default before changing in-memory current selection;
- default persistence failure leaves the previous current/default selected;
- restart after success restores the imported Account from the network default;
- navigation state, logs and projected errors contain no mnemonic, secret, App Passphrase or envelope JSON.

S01 remains `L3 partial` after this slice. HD additional-account and Android+iOS aggregate S01 acceptance remain separate work.

## Local conversion to read-only

Settings → Accounts → Account Details exposes a separate destructive confirmation for a visible Classic account with exactly one exclusively owned, recoverable software signer matching the account address. Pending/deferred and unknown backups, shared or duplicate signing keys, hardware and external signers do not qualify. A verified or previously imported backup state is not proof a usable copy still exists: require the user to explicitly acknowledge their external backup and verify the current wallet passphrase for this exact protected signer.

The conversion runs under the existing wallet-protection gate. Unresolved submissions, loss of foreground authorization, or a stale signer snapshot stop it. Remove only that signer's native biometric enrollment, revoke that account's dApp access, and atomically remove its signer reference and signer record. Keep the Account row, public address, balances, history, preferences and default selection. No on-chain signer, threshold or asset is changed. If native cleanup or the local write fails, the key stays attached; a removed biometric enrollment may need re-enabling. Do not claim physical erasure from device storage or previous backups. Reuse Add signing key to restore local signing to the same address.

### Android first camera permission in account import

For ordinary Add Account (Home or Settings), a confirmed, same-session Android
system camera permission response may restore only the empty recovery-phrase or
Stellar-secret form. The route stores the form kind and origin, not a label,
phrase, private key, derivation setting, passphrase, camera frame, QR callback
or a watch-only upgrade target. Only the original, confirmed camera grant may
reopen one fresh scanner for that same empty form. Recheck camera permission
without reprompting and never import automatically. A lock or actual
app departure still retires the scanner and sensitive form, and does not resume
the import. This does not add camera support to the account-upgrade flow.

### Recovery QR from a photo (Android 16+)
Only an embedded system picker with the dedicated recovery capability offers the photo action in standard mnemonic and private-key import. Open one local photo, decode a single QR on this device, check it with the same import parser, and fill only the current field. Import is still a separate, explicit action. The app does not save or upload the photo, and recommends not keeping recovery QR images in a gallery or cloud backup. Cloud-provider or unrecognized URIs are rejected before file access. Cancel, app background/lock, leaving the form, and a changed import mode invalidate the ephemeral result. On older app binaries, iOS, older Android and watch-only upgrades, sensitive gallery import remains unavailable. Existing camera and public-address gallery routes are independent.
