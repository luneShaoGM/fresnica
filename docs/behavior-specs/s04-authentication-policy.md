# S04 / signing authentication policy

## Reviewed wallet authentication: current delivery boundary

S04/S07, clean-room Adapt. On the pinned SDK/adapter 0.6.0, App unlock never authorizes signing. The qualified Android Release candidate covers supported reviewed Send, Swap, Markets orders (create, edit and cancel), and dApp full transactions including FEX. Each reviewed request needs separate opt-in and fresh strong-device biometric authorization. Debug and iOS still require the App Passphrase for transaction signing. Trustlines, claimable balances and detached Soroban authorization are not promoted by this candidate.

In the staged **dApp whole-transaction** route, all supported Classic and Soroban envelopes now use the same rule as FEX: inspect and display the exact request first. Only Continue can attempt a fresh strong-biometric signature, once, if the preference and a separately qualified native capability are present. The availability check never launches a prompt. Missing, replaced or already-used review credentials cannot start a new attempt. Only a known unavailable/not-enrolled/lockout outcome permits an explicit wallet-passphrase fallback for the same review. Cancellation declines the request; generic failure does not trigger a password prompt. Unsupported operations remain blocked. The staged Android candidate does not change which transactions are supported; activation still follows exact-HEAD review and separate device acceptance by surface.

The staged detached AddressV2 path has its **own** per-review permit and invokes `signSorobanAuthorizationXdrWithSystemAuth` with its own reconstructed entry, never a transaction signer. Its review binds the account, ciphertext, raw preimage, unsigned entry and selected network. The same typed fallback rule applies; verification of ledger expiry, reviewed effects and the returned detached signature still runs. Both domains use one non-queued device prompt lease, including the exact-ciphertext enrollment lookup.

The paired 0.6.0 release distinguishes actual biometric lockout (`system-auth-locked-out`) from cancellation and generic failure. Android device acceptance for wallet Send on Testnet covered authorization, cancellation with immediate successful retry, and cancellation on real background with a rebuilt review. Swap, order creation/edit/cancellation, and dApp full transactions still need their own device acceptance. These results do not activate iOS. The release host marker is exact to the Android-reviewed artifact pair and is absent in Debug. Known unavailable, not enrolled, or locked out can fall back to verified wallet passphrase; cancel does not open it or sign. Account, network, expiry, and already-submitted intent guards still apply. Import/export/reveal remain passphrase-only.

## Wallet passphrase verification presentation

- Requesting an existing App Passphrase uses one compact, keyboard-aware bottom sheet. It shows a shared verification title, labeled secure input, placeholder, and adjacent Cancel/Verify actions. Signing or deletion retains an explicit final action and any relevant risk explanation. Creating a new passphrase and unlocking the App are separate flows.
- Existing-account creation/import/derivation, regeneration, pending-backup reveal and discard, recovery material, passphrase change, protected signing preference changes, and transaction authorization all use this shared prompt. dApp authorization swaps the content inside its existing review sheet instead of stacking native modals.
- Every App Passphrase field (including first-time setup and confirmation), optional recovery-phrase passphrase, and imported private key starts masked and uses the same visibility button. Reveal is local to one field and is cleared on leaving the foreground, disabling or clearing the field, or handing its value off. Recovery phrase words keep their existing visible entry; protection and authorization rules do not change.
- Cancel, Close, backdrop, swipe and system Back do not authenticate or commit. The single busy owner, input clearing, foreground and expiry checks, and existing SDK/biometric policies remain unchanged.

## 2026-12-03 candidate: whole-transaction biometrics, not enabled in the shipping build

S04/S15, Phase 2e/9. Clean-room **Adapt**: use the existing wallet Review, FEX-style single
Classic create/update/cancel offer and sign-only reply. The dApp, not the wallet, submits its transaction.
No new native method. No change to detached Soroban authorization, message signing, recovery, or App unlock.

- The shipping v0.4.0 SDK/adapter and non-attested adapters remain wallet-passphrase-only.
  No adapter is opted in by this change. The candidate seam requires **same-build** exact
  ciphertext/public-key enrollment **and biometric-only native signing**, not the old key-only lookup,
  availability probe, App-unlock proof or device PIN. A candidate permitting iOS device passcode cannot qualify.
- A single approved order in either network is eligible only if the user enabled biometrics.
  Inspection does not open an OS prompt. Review holds an opaque in-memory handle bound to the protected
  signer ID, original ciphertext, selected account, exact transaction XDR and network. A new signed attempt
  reruns normal order preflight, hash, expiry, page/session and selection checks.
- Continue performs one fresh native authorization for that envelope. The shared non-queued protection
  lease spans the exact enrollment check and native call; stale results never go to the page. Cancel
  declines the request. Only explicitly typed unavailable/not-enrolled/lockout opens the wallet password
  prompt; a busy, invalidated or unknown error does not. Password submission repeats order preflight
  and is a separate user action, never an automatic signature.
- **Release gate:** verify matched official SDK + RN adapter, strict biometry only on real iPhone/Android,
  typed lockout distinct from generic failure, upgrade/re-enrollment and successful/failed password rotation,
  cancellation, unchanged transaction body and correct originating-page reply. Exercise Face ID's transient
  inactive versus actual background, navigation and account/network changes while a prompt is open.
  Current foreground retirement is unchanged; do not weaken it just to make the prompt succeed.

### Paired order bridge (host integration, not release evidence)

The reviewed-order gate takes enrollment and transaction signing from **one** adapter instead of
dispatching through the ordinary SDK's blocked biometric method. The host test checks the API 5
positional arguments from `Fresnica/fresnica@db112cf0`: exact stored ciphertext + expected key for
both calls, and original reviewed XDR + network passphrase + reason for signing. It exercises
FEX create/edit/cancel with a mock native endpoint, not a signed transaction or a device.

Production supplies no adapter. When a corrected, paired build is verified, compose
`createReviewedTransactionBiometrics` with that build's RN module at the gate's third argument.
Pass `{ detachedAuthorization: true }` only after separately verifying biometric-only detached signing
and its typed fallback on that same build. Migrate other old enrollment queries to the new
exact-ciphertext contract in the same upgrade. A matching
method list or manifest is not proof: released v0.5.0 permits the iOS device passcode and does not
provide a distinct Android lockout result. Neither it nor v0.4.0 is opted in.

## 2026-12-15 App unlock

This supersedes earlier App unlock interaction rules below. Signing and key
operations retain their separate authorization policies.

- The lock screen has one Unlock button. Attempt automatic unlock once per lock.
  Use strong Android biometrics or the iOS biometric-only policy when enabled.
  Device PIN cannot substitute for wallet authentication.
- If biometrics are disabled, unavailable, unenrolled or locked out, offer the
  wallet passphrase sheet. Cancellation or an unclassified authentication
  failure leaves the app locked without opening another prompt.
- After dismissal, each manual Unlock checks current system availability again.
  If the OS has lifted a temporary lockout, retry biometrics. If the check
  reports unavailable or the prompt still reports lockout, offer the sheet again.
  Elapsed time alone never starts a prompt or grants access.

## 2026-12-02 owner decision and delivery boundary

S04, Phase 2e session access / Phase 9 security, clean-room Adapt of Fresnica's
existing App-lock screen and OS authentication port. Security owns the UX; the
App session owns its foreground, signer inventory and cancellation checks.
No new credential, stored setting, SDK call, native bridge or donor code.

- App unlock and supported signatures should prefer strong biometrics when enabled,
  with verified wallet App Passphrase as fallback if unavailable or when the OS
  ends an unsuccessful prompt. Cancel must not authorize the action or silently
  continue. App unlock and signature prompts are separate; only the wallet
  passphrase can authorize recovery-material import/reveal/export and rotation.
- **Delivered here:** one automatic App-access biometric prompt per mounted lock
  screen when the existing setting and OS availability permit it. If the user
  focuses the password before the availability response, that choice wins.
  The lock screen has no separate biometric instruction or button. Cancel/failure
  leaves the App locked with the password field, without automatically reopening
  the system prompt on that lock screen. The current native
  App-access bridge returns a Boolean, so the UI does not label cancellation as
  a failed password or invent a retry count. Background timeout and privacy
  behavior are unchanged; this is not foreground idle locking.
- **Not enabled here:** biometric signing. The pinned native release remains
  `native-sdk-v0.4.0`; the Mobile adapter intentionally rejects System Auth signing
  and checks enrollment by public key alone. Before restoring any signing entry,
  verify the same-build SDK and RN adapter contract that checks the exact stored
  envelope and signer, including stale enrollment, atomic all-signer rotation,
  failed reprotect and re-enrollment. Enable only operations with their own native
  signing method and fresh request-bound authentication. Do not substitute an
  App-access prompt result or store a fallback credential.
- **Whole-transaction prerequisite:** Mobile shares one protection gate across
  network runtime instances. A whole-transaction signing SDK call and changes
  to protection (rotation or signer registration/domain cleanup) cannot
  overlap. A conflicting attempt returns busy rather than queuing an old
  approval. The signing lease lasts until native settles, independent of route
  retirement. A second biometric request is rejected as busy until the first
  native request settles; it is not queued or converted to a password attempt.
  Only the exact persisted signer envelope is accepted before and after signing.
  These JS-layer checks do not replace the required native envelope-bound
  enrollment and do not enable System Auth signing.
- Standalone `signAuthEntry` still uses the password method. It must not accept
  unexplained invocations; the currently reviewable subset remains a single
  XLM transfer with no subcalls. Broadening it requires verified effects shown
  by default, an expandable full tree, original preimage/account/network/exact
  entry binding and fail-closed checks, independent of UI compaction.
  Canonical legacy requests for the selected network receive an AddressV2
  regeneration hint in the originating dApp's error response, before Review or
  password entry. The existing error code and reject decision are preserved.
  Already-supported Blend whole transactions disclose the verified XLM-debit
  child by default on supply/collateral supply/repay and expose the full
  reviewed authorization tree separately. No transaction parsing acceptance,
  detached-auth scope, native signing or broadcast policy changed.
- Mocked two-signer rotation coverage models the first enrollment being revoked
  before the second staging call fails: neither stored envelope is replaced, the
  old passphrase flow still uses both originals, and existing enrollment may
  require recovery. This asserts Mobile behavior, not native re-enrollment.
- Native acceptance remains separate: cold, manual and background lock; disabled
  or unavailable biometrics; cancel, system retry/lockout and password fallback;
  loss of foreground; VoiceOver/TalkBack. No change to signing or release maturity.

## 2026-11-11 baseline (retained for signing behavior and history)

Owner decision: all wallet-key operations are important, including ordinary
transaction and message signatures. This supersedes earlier routine-signing
System Auth preference and the earlier passphrase-only App-lock limitation.

## Product policy

- At this baseline, App access preferred the OS biometric button when strong biometrics were available
  and enrolled; preserve independently verified App Passphrase fallback. Existing
  protected-wallet cold/manual/30-second-background locking remains unchanged.
- Confirmed network/node switching within the unlocked foreground App requires
  confirmation only. Rebuilding immutable network services carries browsing access
  once to the same signer inventory for at most 30 seconds; background during
  rebuilding cancels it, including a return to foreground before completion.
  Cold launch, manual lock and existing background locking still require unlock.
  No passphrase, biometric proof or signing/export authority transfers. Old
  network services and pending results remain retired; network identity checks,
  endpoint probing, backup/busy/unresolved-submission guards remain authoritative.
  Enabling Developer Mode is a separate warning/confirmation-only operation;
  no protected signer or passphrase is required, including watch-only wallets.
- Every Payment, Trustline, Swap, Claimable and dApp transaction signature requires
  a freshly supplied App Passphrase. Payment, Swap, Trustline, Claimable, SDEX orders, LP exit and dApp signing use an explicit Review Continue button followed by the shared PassphrasePrompt; no inline password field or slide-to-confirm control remains.
  Each explicit attempt consumes/clears the input. Retry requires new input.
  Send and Trustline reuse the existing Swap/dApp transient input implementation
  through a shared presentation primitive: no passphrase in React state or
  controlled render props, only a Boolean presence signal.
- Message signatures require App Passphrase too. The concrete Mobile SDK adapter
  rejects both legacy System Auth signing methods before invoking native code.
- HD derivation supplies fresh App Passphrase only to the canonical SDK/Core
  source-authentication/derivation operation. Do not separately verify all other
  wallet signers. Wrong passphrase or mismatched source yields no product writes.
- Reveal/export, signer derivation/import and key protection changes retain their
  existing passphrase verification and SDK/Core cryptographic boundaries.
- App unlock never creates a signing credential, grants signing/export authority,
  derives an unlock key, signs a dummy challenge, or reveals recovery material.
- See [App unlock](#2026-12-15-app-unlock) for biometric retry and passphrase fallback.

## Ownership and lifecycle

Clean-room Adapt; S04 with S07/S10/S11/S18/S19/S30 authorization consumers.
Application session owns access policy; platform owns the independent
SessionAuthentication port and native OS prompt. Core/SDK retains all key and
cryptographic authority. No dependency, Realm schema or stored credential added.
No donor implementation copied. Existing native System Auth key-domain records
are neither used for App unlock nor deleted by this change. New account create,
import and HD derivation no longer enroll signer unlock keys for biometric signing;
the legacy result field remains `not-configured` for compatibility.

Android uses AndroidX BiometricPrompt without a CryptoObject. iOS uses a fresh
LAContext for each biometric attempt, without authentication reuse. Requests
have distinct IDs so cancellation/old callbacks cannot affect a newer prompt.
Android cancellation settles the JS Promise with false immediately but retains
the native request ID/prompt as busy until AndroidX delivers its terminal
success/error callback. A retry during that drain is rejected before constructing
another prompt; a late cancelled success has no pending Promise to unlock.
Cancellation for a stale ID cannot cancel the next attempt. Request IDs alone
cannot isolate AndroidX's shared per-Activity client callback:
[official BiometricPrompt contract](https://developer.android.com/reference/androidx/biometric/BiometricPrompt).

Native real-background/destruction cancellation plus App generation and signer
inventory fences discard late success. iOS inactive during its system prompt is
not itself a real-background transition. Raw native failure details stay out of
product copy. The existing privacy cover and secure-window protections remain.

## Verification requirements

Automated: enrolled signer still requires passphrase; exact-XDR signed only with
passphrase; wrong/cancelled credentials do not trigger OS fallback or broadcast;
retry has no cached authorization; existing uncertain/original-hash recovery and
account/network/route fences remain. App tests cover biometric success, failure,
fallback, cancel/background/close/inventory mutation, old completion versus a
new attempt, unavailable bridge and strict native true validation.

Native builds and emulator startup are supplementary. Real Android and iPhone
biometric success/cancel/retry/lockout/background, privacy cover, dynamic text and
screen-reader acceptance remain separate. Prior iOS System Auth signing-cancel
coverage is historical under this new policy; genuine iPhone App-unlock biometric
acceptance is still required. No L4 or public-release approval is implied.


## Android cancellation regression (PR #193 P2)

Run `bash scripts/run-session-auth-native-test.sh` with Java 17, the Android SDK
and an arm64 Android emulator (`FRESNICA_ANDROID_DEVICE` defaults to emulator-5554).
The script builds an isolated `com.fresnica.wallet.test.sessionauthtest` debug carrier;
the production application ID and default instrumentation runner are unchanged.
The empty, non-exported debug-only FragmentActivity never opens wallet UI.

The instrumented test uses the production module and actual AndroidX 1.1.0
BiometricPrompt with a deliberately delayed client executor. It verifies immediate
JS cancellation, rejected retry before the old AndroidX terminal is delivered,
single settlement after draining, accepted new attempt, stale-ID cancellation,
and background/cancel/retry. No hardware enrollment, secrets, funding or wallet
writes are needed. This is native mechanism regression, not successful biometric
or wallet product-flow acceptance; physical-device success/lockout/accessibility
and lifecycle acceptance remain separate.


## 2026-11-17 password policy and Send/Swap prompt

Owner-approved S04/S07/S10 slice, clean-room Adapt of Stellar's independent
password overlay behavior. Feature owners: accounts/onboarding/security,
send and swap. Existing Fresnica Capability/SDK/Core remains authorization
and encryption authority; no donor implementation, vault, dependency, native
bridge or envelope-format changes.

Latest upstream baseline `Fresnica/fresnica@85d6cdfd787d45b6ee35294e38379aa76d213e43`
recommends 15 Unicode scalars, permits shorter non-empty phrases only with
explicit offline-guessing risk acceptance, and preserves existing credentials.
Mobile adds product-level rejection for Unicode numeric-only, whitespace-only,
single-character passwords, exact repetition, common whole passwords (including
simple numeric/symbol affixes) and alphabet/keyboard sequences, with
bounded local screening and fixtures, not an entropy claim. These are additional
Mobile constraints; no upstream repository change or SDK release is required.
No forced character-type mixture, credential normalization or remote password
lookup. Existing unlock/verification/HD-source credentials are not re-screened.
New protection and rotation require a fresh acknowledgement for short phrases;
editing the new password clears it. Weak-password rejection cannot be overridden.

Send/Swap Review no longer embeds a password field or pre-announces a password
step. The Continue button opens the shared PassphrasePrompt with title, secure input,
Cancel and Confirm-and-sign only, without a duplicated transaction summary.
An authorization attempt never re-prepares or re-quotes the displayed transaction. Only the separate ordinary Send foreground recovery below may rebuild a new unsigned review. Password is consumed/cleared
before signing with the existing pipeline. Wrong password stays retryable inside
the prompt with new input; cancel signs/submits nothing. Double taps are gated.
Background, focus/account/network retirement and review expiry clear the field
and retire authorization; expiry requires rebuilding Review. App unlock never
becomes signing authority. Send now passes its UI generation guard to the common
submission pipeline, including after an asynchronous signature.

Automated policy, legacy verification, rotation, prompt lifecycle/expiry and
Send/Swap recovery checks are supplementary; Android/iOS native keyboard,
focus, cancellation/error retry and screen-reader product acceptance remain
pending. No L4 promotion or native acceptance claim.


### PR #208 review follow-up: creation compatibility and busy expiry

Existing-wallet creation now calls the account-generation capability only after
its owning authorization step: first-time policy and short-risk acceptance are
checked once; a verified legacy credential is reused byte-for-byte without
re-entering the first-onboarding policy. First onboarding retains its own guard.
Send invalidates its captured generation before returning from Review to the
form, including busy password-prompt expiry. A pre-broadcast signature completed
later cannot create/broadcast a pending intent or overwrite the current UI.
Swap retains the one submission lock until its sole owner settles, even after
Review expiry/rebuild; that owner's finally releases it independently of the
quote/review generation. No new attempt acquires it earlier. Shared durable
pending/original-hash reconciliation after broadcast remains unchanged.
Regression evidence covers complete Create paths (legacy numeric/short and
watch-only first short-risk consent), deferred Send expiry and deferred Swap
expiry/rebuild/settlement/retry. Native product acceptance remains pending.

## 2026-12-01 unified Review interaction

Owner-approved S04 cross-consumer presentation slice (S07/S10/S11/S12/S18/S19/S30), clean-room Adapt of the existing Fresnica Review and shared PassphrasePrompt components. Review shows only the reviewed intent and one ordinary Continue button. The independent prompt consumes a fresh transient password; cancellation clears it and returns to the still-current review without signing. dApp Review replaces the contents of its existing native sheet with the shared prompt to avoid presenting competing native modals. Every consumer retains its capability-owned exact XDR, account/network and session checks, expiry and durable submission/recovery semantics. Non-signing security and onboarding forms are unchanged. Automated flow tests are not Android/iOS native product acceptance.

### Wallet passphrase prompts for recovery and security settings

Opening recovery materials or changing a transaction signing preference for a protected wallet starts the
shared password prompt only after the user chooses that action. Cancel or native
dismissal clears the entered password; the signing preference remains unchanged.
Wrong passwords may be retried only with fresh input. An elapsed/displaced prompt
must never approve a later action. Recovery pins the exact account and selected
signer before prompting and uses the existing password-only reveal, timed output
clearing and clipboard protections. Ordinary preferences follow [S04 security settings](s04-security-settings.md).
The Developer Mode capture warning is the final confirmation and takes effect immediately on acceptance. No App-unlock proof or biometric
signing path may authorize these operations.

## Ordinary Send review cancellation and background return

Qualified Android transaction fingerprint cancellation leaves the current Send review intact while that review remains valid. It consumes no password, returns no signature and starts no submission. A user must press Confirm again for a new native request; timeout or unclassified authentication failures still require a new review.

Actual background revokes the old application session generation and all old signing authorization. A same-process return may reopen an ordinary Send draft from a fingerprint-capable review only for the current network, original visible payer and Home selection. The previous navigator is not retained. The unlocked UI rebuilds a review from account/asset/recipient/amount/memo fields if the previous review deadline has not passed; if it has, or revalidation fails, the recipient draft stays ready to edit. Neither rebuilding nor unlocking starts signing. The draft snapshot is removed at the submission handoff, before a signed payment can be sent, so backgrounding after submission starts can never reopen a fresh payable review. Account/network changes, leaving the route, a cold restart, explicit lock, external payment-link flows and other features cannot reuse this in-memory return slot. No XDR, passphrase, enrollment data, native request or transaction approval survives through it.
