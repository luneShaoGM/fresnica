# Fresnica Mobile Product Traceability Ledger

## 2026-11-26 S15–S18 candidate: read-only FChain directory connection

The dedicated branch implements the owner-approved first connection for a
user-opened, live validated FChain directory entry. Manual URLs still need
explicit consent. This candidate does not expand signing or notification
authority. See [launch behavior and trust boundary](behavior-specs/s15-trusted-catalog-launch.md).
Merge, independent exact-HEAD review and native product-flow acceptance are not claimed.

## Current implementation index — 2026-11-24

Current merged baseline: `main@6ed7b7c9d4c1ccf93e19dfc4265ec37d8a8b3f7d`, including #231 UI, #230 SEP-53 reply repair and #228 Android foreground dApp local notifications. GitHub/current code governs implementation status; the dated evidence below keeps its original SHA and scope. This refresh corrects obsolete scaffolding/blocker descriptions and does **not** promote any row to L4 or assign old native evidence to a new HEAD.

The `fix/audit-state-contracts-2026-11-24` changes for S30 review lifetime, S11 cache invalidation/discovery, S02 associated-data cleanup, S01 sensitive input/backup lifetime and S05/S06 credit availability remain **repair candidates pending unified exact-HEAD Review**. See [behavior scope](behavior-specs/audit-state-contracts-2026-11-24.md) and [current progress / final evidence register](fresnica-mobile-current-progress-and-next-plan.md). This index adds no new product ID or global registry.

Actions A1–A5 are merged. #228 Android foreground dApp local notifications is merged with one-time consent; iOS delivery is unsupported and native product acceptance remains pending. #78 automation stays paused. WalletConnect remains off, M addresses remain owner-paused, and Terms content/version/acceptance policy still needs owner input. Soroban contract assets/auth-entry, hardware/full multisig, full notifications and release remain later scope. Stage 9 real-iPhone System Auth cancellation/retry is still deferred; current signing policy requires fresh App Passphrase and does not inherit authorization from biometric App access.

## 2026-11-26 Activity / FEX shortcut — implementation candidate

Owner-approved clean-room Adapt: Phase 2b, S05/S13/S15/S23; [behavior specification](behavior-specs/activity-fex-shortcut.md). No maturity/native acceptance promotion. Owner follow-up (2026-12-01, S15/S17/S18): only the fixed built-in FEX shortcut may mint the existing bounded public-read launch proof; ordinary website confirmation, Activity, preferences and signing authorization remain authoritative. No new dependency, schema or donor source.

## 2026-11-20 Actions alignment — A1–A5 merged; native acceptance pending

Owner requested all identified Stellar Actions differences, delivered in successive slices. [Behavior and complete queue](behavior-specs/actions-stellar-alignment.md): A1 panel → A2 general scan → A3 persistent Recent → A4 featured suggestions → A5 final shortcuts/Swap preflight. Trace: S05 shell / S09 / S10 / S14–S17; §7.8 HomeActions and §14 modal roles, clean-room Adapt. A1 uses the existing shared modal and retains current Capability availability/routing. A1 merged via #205 and A2 via #212 (merge `c4044fac0f58ec65606f83f7b0edacb7da3317d0`, reviewed HEAD `4c7950f418f417009e95e516271c5c9b3ab3bf88` APPROVED, no P1/P2/P3). A3 merged via #214 (merge `35da3b71ca3c79eb3e2919eec6a948e53d4c5cfb`, reviewed HEAD `e06e1b08203540683b6215ecebeb403a0f6c487a` APPROVED, no P1/P2/P3). A4 merged via #217 (merge `6afc2938273ef565c124a7fc75c2ba2838c4d1ef`, reviewed HEAD `5954112d7d85f90ec72bd4bdb73feea6f1e3376c` APPROVED, no P1/P2/P3). A5 merged via #219: S05/S10 Swap-only fixed inventory, live Pay-source eligibility, one-source direct/multi-source choice and the existing exact-XDR Swap flow. All five implementation slices are merged; native acceptance remains open. No maturity/native acceptance upgrade. Later slices retain all frozen authentication, M-address deferral, account/network and exact-XDR boundaries.

> Stage 0 stable product ledger. Source behavior comes from `origin/Stellar@stellar-migration`; security/business semantics come from `origin/fresnica`. Donor implementation is clean-room by default under `docs/provenance/README.md`.

PR #219 follow-ups addressed the three P2 findings on reviewed HEAD `02590e88e3402c8de63fefd304b54454a3c92f7e`: synchronous retirement of each presented Actions callback lifetime; an explicit history-only recovery path independent of new-trade asset preflight; and exact asset-pair existence checked against the same current account snapshot as Pay projection. The later background-query cleanup P2 on `b600c6dee78a286b702df3d9e955591ebbafce5e` was also fixed. Final HEAD `2bb0de2e3c68d68f30bb22538076d7244199470d` received [Work APPROVED](https://github.com/luneShaoGM/fresnica/pull/219#pullrequestreview-5988537326), with no unresolved P1/P2/P3, and merged at `6286d1a9dbb7f41d59d08ed48b13d6b6a0efdea9`. Independently checked targeted tests: 5 suites / 115 tests; CI merge-tree tests: 303 suites / 2,857 tests. Existing S10 reconciliation, selection/focus/network boundaries and no-rebroadcast behavior are reused. The [Actions native acceptance matrix](behavior-specs/actions-stellar-alignment.md#implementation-delivery-and-remaining-native-acceptance--2026-11-20) records the remaining device/simulator flows; no native acceptance or maturity promotion is claimed.

> **当前实现与历史证据分列：** 下表按 2026-11-24 基线更新支持范围；正文中带日期的候选/验收记录是当时快照。不能由缓存、索引或本轮自动化回归推导整个 S06/S14/LC5 已原生验收，也不能用旧 reviewed HEAD 批准修复分支。

| ID | Product behavior | Target owner | Decision | Provenance path | Current implementation / remaining scope | Recorded maturity / evidence boundary |
| --- | --- | --- | --- | --- | --- | --- |
| S01 | Create/import/watch-only/HD account entry | accounts/onboarding + Account/Signer | Adapt | clean-room | Create/Import/HD/watch-only and backup verification/recovery are merged; historical dual-platform aggregate retained. Sensitive-input/backup lifetime repair is a local candidate; required repeatable aggregate and accessibility closure remain | L3 / L4 partial; no new native claim |
| S02 | Account list/select/label/sort/hide/delete | accounts + Account | Adapt | clean-room | Lifecycle and explicit Classic runtime-network context are implemented. Associated Claimable/risk/grant cleanup and late-response retirement are current repair candidates; surviving shared-address/signers and global Contacts must remain | L3 / L4 partial; repair pending Review |
| S03 | Reveal mnemonic/secret/change passphrase | accounts/security + Signer/Backup | Adapt | clean-room | Reachable recovery reveal and all-signer reprotect/atomic envelope replacement use SDK authority; fresh authorization and backup rules apply. Hardware and complete native/device acceptance remain separate | Implemented; no maturity promotion |
| S04 | App lock/auth/security/privacy controls | security + Application Security | Adapt | clean-room | Real session lock, OS biometric App access/passphrase fallback, bounded timeout, privacy and persisted preferences are merged; signing remains fresh-passphrase. [Current authentication policy](behavior-specs/s04-authentication-policy.md) and [settings](behavior-specs/s04-security-settings.md); real-device acceptance is separate | L3 partial |
| S05 | Home balances/availability/refresh/inactive/Friendbot | home + Balance/Network | Adapt | clean-room | Horizon reads, partitioned display cache and lifecycle invalidation; Friendbot Testnet-only. Native reserve and XLM fiat estimate exist; full issued-asset valuation remains open. Credit availability repair is a candidate; historical dual-platform aggregate retained | L3 / L4 partial |
| S06 | Asset discovery/details/icons/risk | assets + Asset Discovery | Adapt | clean-room | Classic TOML/catalog/metadata caches, default-ON public icons with persistent privacy opt-out, asset sheet and Manage Assets entry are implemented; directory/icon data grants no trust or signing authority. Soroban asset product, full valuation/risk and native aggregate remain incomplete | Implemented subset; native acceptance incomplete |
| S07 | Send/CreateAccount + memo families | send + Payment/Transaction | Adapt | clean-room | Single form → review sheet → explicit authorization, G/Contacts/Request/QR and None/Text/ID/Hash/Return implemented. Current fresh-passphrase policy supersedes historical routine System Auth signing. 2026-09-18 aggregate keeps its original SHA; iPhone System Auth cancel/retry remains Stage 9 debt | L3 partial |
| S08 | M-address/muxed identity | send/request + Destination | Adapt | clean-room | Explicitly paused by owner; current product retains G-address behavior without silently decoding or accepting M addresses | Deferred by owner |
| S09 | Request/QR/scan/share/deep link | request + Intent/system ports | Adapt | clean-room | SEP-7 generation, Copy/Share/QR, paste/camera/single-photo QR/deep-link ingress and explicit Send review implemented; A2 Actions general scan is wired. Ingress is public input, not authorization | Implemented; native permission/lifecycle matrix pending |
| S10 | Path Payment strict send/receive swap | swap + Path Payment/Transaction | Adapt | clean-room | Quotes/expiry/slippage, live Spendable/Max, exact-XDR review/sign/submit and uncertain recovery implemented; Home/Actions and A5 source selection wired. Former #134 contract blocker is stale; Return memo remains rejected | Implemented; native aggregate pending |
| S11 | Claimable balance list/risk/claim | claimable + capability | Adapt | clean-room | List/risk partitions, user overrides and shared-pipeline claim are merged (#178). TTL/revision freshness, Home first discovery and cleanup retirement are this repair candidate, not accepted new native behavior | Implemented; repair pending Review / native acceptance |
| S12 | SDEX orders and liquidity pool list/details/exit | markets + order/pool capabilities | Adapt | clean-room | Order list/create/update/cancel and LP positions/details/exact-or-all exit with optional share-trustline cleanup implemented; [behavior](behavior-specs/s12-markets.md). Deposit/pool creation/order-book/chart/fills remain outside supported scope | Implemented subset; native aggregate pending |
| S13 | Activity list/filter/search/detail/participants/offline UX cache | activity + History | Adapt | clean-room | Horizon authority + replaceable network/account-scoped Realm cache; Android aggregate closed, iOS reconnect product evidence still open; [list alignment](behavior-specs/s13-activity-list-alignment.md) Slice 1 merged #145/#146/#147 at main c7e525bf; [path history Slice 2](behavior-specs/s13-path-payment-history.md) merged #148 at main 0171f860 with successful actual legs/Swap/read cache; [offer/pool Slice 3](behavior-specs/s13-offer-pool-history.md) merged #149 at main d6e744a1 with read-only offer intent and actual signed pool reserve legs; [claimable/clawback Slice 4](behavior-specs/s13-claimable-clawback-history.md) merged #150 at main 61d69a8a with four operation-only read families and honest missing money; [contract Slice 5a](behavior-specs/s13-contract-history.md) merged #152 at main 1b8aeb6c with invoke/create/upload identity and SAC events; [maintenance Slice 5b](behavior-specs/s13-maintenance-history.md) merged #154 at main f08dba6a with exact TTL/sequence parameters; [trust/sponsorship Slice 5c](behavior-specs/s13-trust-sponsorship-history.md) read-only authorization/flags and sponsorship projections are implemented, alongside later verifiable claimable effects and manual asset visibility; missing effects never become invented money/current state. The above SHA references are historical delivery evidence; complete native acceptance remains open | L3 partial |
| S14 | dApp catalog/search/category/icons | dapps + Catalog ports | Adapt | clean-room | Public catalog/search/categories, network-partitioned Realm cache, details, optional safe icons and offline hydration implemented; catalog membership is not an origin permission or signer authorization | Implemented; native acceptance incomplete |
| S15 | Recent/disclaimer/custom URL | dapps + preferences | Adapt | clean-room | Canonical custom URL/disclaimer and persisted network-scoped Recent implemented, including Actions A3/A4 launch paths; visits remain separate from grants | Implemented; native acceptance incomplete |
| S16 | dApp browser/origin/navigation lifecycle | dapps + platform/dapp-browser | Adapt | clean-room | Controlled WebView/session, origin/navigation and background/network/account retirement paths implemented; unsupported transports/requests fail closed | Implemented; native matrix incomplete |
| S17 | dApp permissions/session/revoke | dapps/security + permission capability | Adapt | clean-room | Origin/account/network-scoped grants and Connected dApps revocation are merged; account-delete cross-network grant cleanup is this repair candidate. Read permission never grants standing signing authority | Implemented; cleanup pending Review / native acceptance |
| S18 | Freighter account/network/transaction requests | dapps + Transaction/Signing | Adapt | clean-room | Account/network replies and exact-XDR review cover the [bounded Classic operation matrix](behavior-specs/s20-dapp-classic-asset-and-signing.md), including payment/path batches, ordered activation and XLM funding, first trustline and self-swap, orders, pools, trustlines and unconditional balances. Arbitrary envelopes still fail closed; see the [protocol-wide review/verification inventory](behavior-specs/dapp-transaction-parity.md) | Implemented bounded subset; native acceptance incomplete |
| S19 | SEP-53 message signing | dapps + Fresnica native | Adapt | clean-room | [Freighter message review/SDK signing](behavior-specs/s19-dapp-message-signing.md) and #230 original-reply-handle/expiry repair are merged after #231 UI; [native repair evidence](test/sep53-native-reply-fix-2026-11-23.md) retains its original implementation/runtime SHAs | Merged; complete native acceptance still open |
| S20 | Soroban transaction, auth-entry and token requests | dApps + Fresnica native | Adapt | clean-room | [Reviewed Mainnet and Testnet Soroban intents](behavior-specs/s20-dapp-soroban-transaction-signing.md) including six single-XLM requests on pinned Blend pools, plus separate bounded AddressV2 authorization. [Classic trustline review](behavior-specs/s20-dapp-classic-asset-and-signing.md) remains separate | Historical Testnet collateral supply verified on both simulators; broader native acceptance open |
| S21 | Browser commands/device/share/data bridge | dapps + controlled platform ports | Adapt | clean-room | Supported Freighter/session handling and [Android foreground local notifications](behavior-specs/s21-dapp-local-notifications.md) with one-time consent are implemented; iOS delivery is unsupported. Remaining device/share/data commands require their own contract; WalletConnect stays off | Partial; full bridge matrix and native notification acceptance incomplete |
| S22 | Address book/destination picker | contacts + Contacts capability | Adapt | clean-room | [S22 spec](behavior-specs/s22-address-book.md): #145–#147/#151/#156 merged global contacts (Realm v9, CRUD, sectioned directory, exact typed-Memo duplicate policy, local identities/Settings QR); #159 merged G-address Memo Return (distinct from Hash in Contacts/Request/SEP-7/SDK/exact-XDR Payment, explicitly unsupported by Swap/PathPayment); #162 merged Activity participant editor QR and G-only Send Details→Recipient→Summary, contact/Request/QR prefill, Back/edit, borrowed Memo clearing and review. Work APPROVED on final exact #159/#162 HEADs; #162 remote CI 217 suites/2148 tests plus Android/Apple/Realm passes. **M-address support paused by user**; trusted remote name/avatar source unavailable (local-only fallback); native/real-device acceptance deferred, not L4 | L2/L3 partial |
| S23 | General settings/language/display/theme/feedback | settings + Preferences/locale/AppTheme | Adapt | clean-room | Persisted light/dark/system/image theme and image palette, language, USD/EUR/CNY, haptics/separators/reserve preferences implemented; fiat estimates cover XLM only. Full visual/native acceptance remains open | L2/L3 partial |
| S24 | Network list/switch/custom endpoint | settings + Network | Adapt | clean-room | Mainnet default, warning/confirmation Developer Mode, network/node management and explicit recovery contexts implemented; switching preferences conveys no signing authorization | Implemented; native matrix incomplete |
| S25 | Developer settings/session logs/diagnostics | settings + Diagnostics | Adapt | clean-room | Reachable Developer-Mode-gated redacted Session Logs supports refresh/clear/share, plus session/version identity; broader diagnostics and native export/lifecycle acceptance remain incomplete | L1/L2 partial; implemented subset |
| S26 | Help/Credits/Terms/ChangeLog/browser | settings/support + system browser | Adapt | clean-room | About/support links and read-only Terms/Credits surfaces exist; owner legal text/version/acceptance policy, ChangeLog and full support/release closure remain open | Partial implementation; owner inputs pending |
| S27 | AppState/privacy/clipboard/camera/files/share permissions | app/platform/system | Adapt | clean-room | App lifecycle/privacy, scoped camera/photo QR, clipboard/share/deep-link ports and #228 Android foreground dApp local notifications implemented; full notification/backend and platform/device matrix remain later scope | Implemented subset; native acceptance incomplete |
| S28 | External/hardware signer provider | accounts/security + external signer | Adapt | clean-room | Requires device-verified Ledger/provider matrix and Fresnica prepare/apply product integration; candidate device names are not support promises | L2 seam only |
| S29 | Old Stellar/Xaman data behavior | app/persistence migration guard | Exclude old-data migration; Adapt fresh-start detection | clean-room | final app identity + legacy detection | L0 |
| S30 | Trustline Add/Set Limit/Remove | trustlines + Trustline/Transaction | Adapt | clean-room | Fresnica Trustline contract and historical 2026-09-20 post-#59 aggregate retained. Current route-account/focus/selection lifetime repair is a candidate; shared pending/recovery remains unchanged; required gate and reliable VoiceOver depth remain | L3 / L4 partial; repair pending Review |

## Delivery and acceptance map

This map assigns construction order without reducing final scope. An ID is complete only when its row-specific behavior and the execution-plan Feature Definition of Done both have current evidence.

| Target stage | Trace IDs | Acceptance anchor |
| --- | --- | --- |
| Stage 0 / 0A | S01–S30 | Every implementation PR names IDs; provenance path is recorded; donor-derived behavior has a clean-room behavior specification before code is written. Current target tree passes the fixed donor exact-blob/marker gate, and donor-informed presentation receives a separate human structure review; automated zero-collision is necessary but not sufficient. |
| Stage 2.5 | Current ledger-write IDs S07 and S30; mandatory later for the ledger-write portions of S10–S12 and S18 | **Passed 2026-09-10 for the shared recovery gate.** Pending submission is persisted before broadcast; reconciliation uses the original network-bound transaction hash; unresolved duplicates are blocked by network + account + economic intent with no time expiry. Payment and Trustline prove the shared implementation before another write type is added. |
| Stage 3 | S04, S23, S24, S25, S27 | Shared shell/theme/modal/error/diagnostic/lifecycle carriers exist; a minimal native-flow E2E harness proves they work across feature boundaries. |
| Stage 4 | S01–S08, S13, S30 and the local-wallet portion of S04/S23/S24/S27 | Account lifecycle, Home, Send, Trustline, Activity and core Settings meet their §9 flows, failure states, localization/accessibility and native/E2E evidence. S13 additionally proves network/account-isolated cache hydration, honest offline/last-updated presentation and Horizon revalidation without treating cache as complete history or resuming persisted cursors. Blocked memo/muxed/security semantics remain explicit, not silently excluded. S30 additionally proves Add/Set Limit/Remove, exact asset identity, pre-sign ledger revalidation and Stage 2.5 recovery. |
| Stage 5 | S09 plus the destination/deep-link portions of S08/S27 | QR, share, SEP-7, paste/scan and deep link converge on one typed parser/router and fail closed on network or asset mismatch. |
| Stage 6 | S10 | Strict-send and strict-receive quote/review/expiry/slippage/submit flows use the shared transaction and recovery pipeline after the upstream capability is authoritative. |
| Stage 7 | S14–S21 | Catalog, browser, origin policy, permissions, Freighter request matrix, SEP-53/Soroban and controlled system bridges are clean-room, revocable, auditable and routed through standard review/sign/submit. |
| Stage 8 | S03, S06, S11–S13, S22–S28 | Remaining asset, claimable, LP, contact, diagnostics, support, platform and external-signer behavior reaches the relevant §7/§9 contract. Hardware support is limited to combinations proven on actual devices. |
| Stage 8B | Backend-dependent portions of S14, S17, S24 and S27 | Versioned backend contracts and threat models exist; unavailable/not-configured/degraded states are honest and do not block unrelated local-wallet capability. |
| Stage 9 | S04, S24, S27, S29 and all release-critical IDs | Android Application ID is `com.fresnica.wallet.test` (2026-11-13 owner decision; native namespace `com.fresnica.wallet`); the new iOS Bundle ID is frozen; legacy data is never silently adopted or erased; release signing, SBOM/provenance and critical native E2E matrix pass. |

## Stage 2.5 recovery evidence

- Initial recovery evidence head: `5db3610` (includes `043c947`, `3651aa7`, `b035037`, `6e50817`, `8f5bffd` and Horizon transport fix `eaa1e8c`).
- Merge-review closure: `8a3ff12` queues one trailing reconciliation when a trigger arrives during an active single-flight run; `f1c47c3` rejects any reconciliation outcome whose returned transaction hash differs from the persisted pending hash; `3801415` adds real Realm v2→v3 migration coverage and the pre-broadcast crash-window fail-closed test.
- Post-review local gate: `npm run check` 56 suites / 288 tests passed; `npm run test:realm`: 19/19; provenance/architecture/locale gates passed.
- Android real-Testnet process-death smoke: transaction `f4c319cbe5db754888a419af7311901331ebf1b5a9209d2dd7fff8cd057e1417` persisted uncertain under PID 7631, process was force-stopped, PID 7773 reopened the same Realm and reconciled the same network/account/source/hash to confirmed without signing or broadcasting again.
- Android and iOS current-head native runtime smoke both passed after the NetInfo dependency was integrated; iOS also completed a fresh simulator build.
- This evidence passed the S07/S30 **shared recovery gate only**. At the time of this Stage 2.5 evidence, both product rows remained `L3 partial` pending their later Stage 4 user-flow, failure, localization/accessibility and native/E2E acceptance; current maturity is recorded in the delivery map and the later per-slice aggregate evidence below.
- Future ledger-write slices S10–S12 and S18 must consume this recovery path; passing Stage 2.5 is not permission to implement them before their own Stage/Capability gates.

## Stage 3 product native-flow carrier evidence

- `npm run smoke:product-flow:android` is the canonical fresh-build carrier. It uses production `createAppServices` with an isolated Realm path, generated-mnemonic onboarding, programmatic low-level backup-state completion/bootstrap, the production `AppNavigator` main branch, Balance capability, and the Send product flow against Stellar Testnet. That direct completion is test infrastructure and does not count as user mnemonic-verification proof.
- Two independent Android runs on 2026-09-10 both reported `onboarding -> pending-mnemonic-backup -> ready`, active Balance reads, and successful Testnet writes. Transaction hashes: `5b606a230dfd30e4a378474b1774599c433778a0344122c752db8b060e5cd1d7` and `f3a2acf2751cee4d787fed3b248c70a4ce20d7bf3833f163c9bafedacf65bd50`. Each fresh source moved from `10000.0000000` to `9997.9999900` XLM.
- `npm run check` now validates the harness shell syntax plus its JS Prettier/ESLint gates without performing network writes. Full tap/visual/accessibility/System Auth device E2E remains per-slice acceptance work, so this closes the Stage 3 carrier requirement only.
- Detailed command, isolation, redaction, and scope notes: `docs/product-native-flow-smoke.md`.

## Stage 4 S02 account-label evidence

- Account label rename is implemented as a clean-room S02 sub-slice. The Account capability trims the requested label, treats an unchanged trimmed value as a no-op, and delegates only `label + updatedAt` persistence to the injected Account repository; account address/network/identity/sort/visibility and signer relationships are not rewritten.
- Memory and Realm implementations share the same repository contract; Realm integration proves the renamed label survives close/reopen. Missing account fails closed.
- Settings → Accounts → Account Detail exposes a localized edit-label modal. Save refreshes App bootstrap through the existing `onAccountsChanged()` path; failure remains in the modal with stable localized copy. Android emulator validation on 2026-09-11 proved `BeforeRename → BeforeRenameAfter` in Account Detail, the Accounts list, and again after force-stop/restart.
- This evidence closes **rename only**. Hide/show + local delete and Sort/reorder are closed by the separate evidence blocks below; aggregate S02 maturity is still reviewed independently.

## Stage 4 S02 hide/show and local-delete evidence

- Lifecycle branch `stage4/s02-account-lifecycle-2026-09-11` is based on `main` after PR #39 and adds only narrow local visibility/delete policy. The last visible account cannot be hidden; hidden records remain in Settings → Accounts and can be restored, while Home/account selection filters them out.
- Local delete is blocked while the target account has any unresolved `submitting`/`uncertain` submission. It delegates the actual mutation to the existing Account repository, preserving shared signers until their final account reference is removed. Deleting the true final account is allowed and the existing onboarding bootstrap resolves the empty repository to `onboarding`; deleting the last visible account while hidden records remain is blocked to preserve the main-shell invariant.
- Selected-account reconciliation uses stable `sortOrder → createdAt → id` ordering and chooses the next previously visible account after the current account is hidden or removed. Delete UI uses explicit second confirmation and states that only the local wallet record is removed, not the Stellar on-chain account. Navigation/bootstrap refresh happens only after repository deletion succeeds; failure remains on Account Detail.
- Implementation and acceptance target `a75914b25efb6959ca22b0e7582c96e21e8e5140`: `npm run check` **60/60 suites, 309/309 tests**, ESLint **0 errors / 23 warnings**, architecture/alias/provenance/locale gates passed; locale dictionaries share **122 keys**; donor gate scanned **359 files with 0 unapproved exact donor blobs**. `npm run test:realm` passed **23/23**. Remote CI, Realm Integration, Native Android Gate and Native Apple Gate were all green on that exact head.
- Android emulator native acceptance on 2026-09-11 proved hide/restore persistence across restart, last-visible Hide/Delete guards, unresolved pending deletion blocking, stable selected-account takeover, shared-signer retention until reference count reaches zero, final-account deletion into the existing Onboarding bootstrap, and a real Realm write-failure path that stays on Account Detail without a success refresh/navigation. This closes the **Hide/Delete sub-slice only**. Sort/reorder is covered separately below and does not alter the frozen lifecycle policy.


## Stage 4 S02 sort/reorder evidence

- Independent branch `stage4/s02-account-sort-2026-09-11` is based on merged `main@7ff333c` and changes only local display ordering / `sortOrder` semantics. It does not modify the frozen rename, hide/show or delete policies.
- Account ordering is centralized as `sortOrder → createdAt → id`. Adjacent move operations persist `sortOrder + updatedAt` only through one batch repository mutation; Realm resolves all records and writes them in one transaction. Missing-account failure therefore cannot partially reorder the wallet. New accounts append after the current maximum `sortOrder` instead of reusing zero.
- Settings → Accounts exposes neutral localized Move up / Move down controls. Hidden accounts remain manageable in the same local ordering and keep their hidden flag; Home continues to filter hidden accounts before applying the shared stable order. A still-visible current account keeps its selected identity during a live reorder.
- Implementation/native target `fc169947ddcf76634c7846f517afd1b003c18459`: local `npm run check` passed **61/61 suites, 318/318 tests**, ESLint **0 errors / 23 warnings**, architecture/alias/provenance/locale gates passed; locale dictionaries share **125 keys**; donor gate scanned **361 files with 0 unapproved exact donor blobs**. `npm run test:realm` passed **2 suites / 26 tests**, including atomic repository sort updates and close/reopen order persistence.
- Review accessibility closure started at `fc477902e5d41600d6aa2dc68a28054d46ac1620` with disabled visual/accessibility state, explicit failure announcement and style extraction. Final review-fix target `dcca4923ac978631f2d5101dbc8dee7b05105201` keeps `AccessibilityInfo.announceForAccessibility` as the single proactive screen-reader announcement path and removes the assertive live region from the same inline error to avoid duplicate TalkBack speech. `AccountsScreen.tsx`, `styles.ts` and `AccountsScreen.test.ts` are all Prettier-clean, and the minimal UI suite now also guards that the rendered error stays passive. Local `npm run check` passed **62/62 suites, 321/321 tests**, ESLint **0 errors / 23 warnings**; provenance scanned **363 files with 0 unapproved exact donor blobs**; `npm run test:realm` remains **2 suites / 26 tests**. The sort capability, Realm mutation, account-selection logic and frozen Rename/Hide/Delete implementation were unchanged by both review fixes.
- Android emulator acceptance on 2026-09-11 created disposable watch-only `SortB` / `SortC` records beside existing account `11`. Moving current `11` down changed the Settings order from `11, SortB, SortC` to `SortB, 11, SortC` while Home still reported `Current account 11`. Hiding `SortC` and moving it up produced `SortB, SortC, 11` without clearing the `Hidden` state; after force-stop/restart the same order and hidden state were restored. Test records were deleted afterward, leaving the pre-existing account in place.
- Selected account ID remains transient session state by existing design; cold start therefore continues to resolve the first visible account from persisted order rather than introducing a new selected-account persistence policy in this slice. This keeps Sort/reorder limited to `sortOrder` while making the restart guarantee specifically about durable ordering. S02 remains `L2/L3 partial` pending independent aggregate review.

## Stage 4 S02 aggregate maturity review — 2026-09-14

- Review target: merged `main@4e9101b13cbf26e96e7454192fd34884150c86d9`. Its tree is byte-for-byte identical to final PR #41 head `22a61192ea0bf91b6cf62dafb1d93fcc9a8586b6`, whose CI #365, Realm Integration #168, Native Android Gate #220 and Native Apple Gate #215 all succeeded. Current-main targeted S02 verification passes **7/7 suites, 32/32 tests**; full `npm run check` passes **62/62 suites, 321/321 tests**, ESLint remains **0 errors / 23 warnings**, provenance is **363 files / 0 unapproved donor collisions**, locale is **125 keys**, and the Realm integration suites pass **26/26** when run with the arm64 Node runtime matching the installed Realm prebuild.
- Cross-sub-slice composition is coherent: rename mutates only `label + updatedAt`; sort mutates only ordering metadata; hidden accounts retain global order while Home filters them; a still-visible selected account survives reorder; hide/delete reconciliation chooses the next prior-order visible account; delete remains blocked by unresolved submission and by the final-visible-with-hidden invariant; shared signers remain until the final reference is removed; final-total-account delete still returns through the existing onboarding bootstrap. No new aggregate logic defect was found in these merged behaviors.
- **Maturity decision: keep S02 at `L2/L3 partial`; do not promote the whole row to L3 or L4 yet.** The outstanding functional gap is the `select` part of S02. The Stellar reference has a visible-account switch/select overlay that permits choosing a specific account and persists the default account. Fresnica currently stores `selectedAccountId` only in `MainTabsNavigator` state, initializes it from the first visible account, and tapping the Home account summary merely cycles with `nextVisibleAccountId()`. `docs/stellar-source-parity.md` still records the account picker as `BEHAVIOR_MISMATCH`. This difference needs an explicit final Adapt decision plus direct-selection UX and selected/default-account persistence semantics before the S02 row can be signed off as fully L3.
- **L4 evidence is also incomplete.** The Android manual evidence proves rename, lifecycle, and sort in separate accepted sub-slices, but there is no single current-main aggregate flow covering list → direct select → rename → reorder → hide/restore → delete → restart. There is no iOS S02 product/UI flow evidence. The current product-flow harness accepts only `android` and exercises onboarding/balance/send rather than S02; Native Apple Gate proves build plus FresnicaCore/Realm runtime smoke, not account UI behavior; no CI job currently requires the S02 product flow.
- §7/§9 presentation completion also remains partial: account list/detail still contain hard-coded English product copy, and rename/hide/delete do not yet have the same explicit accessibility/dynamic-font/screen-reader-order acceptance depth that Sort gained during review. These do not invalidate the merged sub-slices, but they block an L4 claim for the aggregate feature.
- Minimal closure plan: first ship an isolated **S02 selection/picker** slice that resolves direct selection and persistence policy without reopening frozen Rename/Hide/Delete/Sort semantics; then run one aggregate Android + iOS product-flow acceptance on the resulting main tree and promote to L3/L4 only from that evidence. The separate repository-wide `format:check` coverage debt remains an engineering-quality PR and must not be mixed into S02 behavior.

## Stage 4 S02 direct-selection/default-account evidence

- Independent branch `stage4/s02-account-selection-2026-09-14` implements the remaining direct-selection product gap without modifying the frozen Rename, Hide/Delete or Sort/reorder implementations. The picker contains only visible accounts on the active network and reuses the shared `sortOrder → createdAt → id` order. Session `selectedAccountId` remains app-owned rather than moving into Feature or Account Capability. The approved aggregate review above is preserved from PR #42 commit `3274872e1b3f77457ecc4d8c313fd673f5735270`; PR #43 includes that commit as branch history so the intended merge order is **PR #42 first, then PR #43** without duplicating the evidence after #42 reaches `main`.
- Realm schema v4 adds `DefaultAccountPreferenceEntity`, keyed by `networkId`, for the public default account id and `updatedAt`; Account records gain no default field. Explicit selection validates the target, persists the network default first and only then updates session state. A failed explicit write therefore leaves the current account unchanged, keeps the picker open and exposes localized passive error text plus one proactive accessibility announcement. Automatic hide/delete reconciliation keeps a valid session fallback and retries persistence without changing the frozen lifecycle capability. Invalid persisted defaults normalize to a current-network visible account; restoring a hidden account does not reclaim default status; final-total-account onboarding clears that network preference.
- Independent-review P2 closure `09b0e8bc236d878685432c197564c43248529e5b` handles the previously unmodeled **zero visible accounts on the active network** state without changing Hide/Delete policy. `resolvePreferredVisibleAccountId` now returns no selection instead of throwing, and `MainTabsNavigator` routes that state to the current-network Settings/Accounts recovery stack. Only records from the active network are exposed there: hidden current-network accounts can be restored, an empty current-network set can add an account, and a visible account from another network is never adopted as the active selection. A navigation regression test covers this render path.
- Implementation/native target `fa315e0d8a8eefe68347de6365146557f4b0bd60`: clean detached-worktree `npm run check` passed **64/64 suites, 339/339 tests**, ESLint **0 errors / 23 warnings**, architecture/alias gates passed, locale dictionaries share **129 keys**, and provenance scanned **370 files with 0 unapproved exact donor blobs**. Targeted source Prettier and `git diff main...HEAD --check` passed. Realm integration passed **2 suites / 28 tests**, including v2→v4 and current v3→v4 migration, network isolation, close/reopen, same-network replacement and independent clearing. Remote **CI #368**, **Realm Integration #171**, **Native Android Gate #223** and **Native Apple Gate #218** all succeeded on this exact implementation head.
- Android emulator acceptance on 2026-09-14 used `emulator-5554` (`sdk_gphone64_arm64`, API 36) with existing visible accounts `11` and `PickB`. Opening the Home account picker showed both accounts and direct-selecting `PickB` changed Home from `Current account 11` to `Current account PickB`; force-stop/restart restored `PickB`. Hiding current `PickB` through the already-accepted lifecycle UI reconciled Home to `11`, and another force-stop/restart restored `11`. Restoring `PickB` made both accounts visible again, but a final restart still selected `11`, proving restore does not steal the persisted default. The pre-existing account state was preserved; no disposable account deletion was needed.
- Narrow independent re-review subsequently passed with no new P1/P2. PR #42 merged first, PR #43 then synchronized the new `main`, reran the exact-head gates, and merged as `48b77acc580b8dd47ea7f68b581c5c49ca67d8fb`. At that merge point S02 correctly remained `L2/L3 partial`; the later dual-platform aggregate acceptance below is the evidence that supersedes that maturity state.

## Stage 4 S02 dual-platform aggregate acceptance — 2026-09-15

- Acceptance target is merged `main@48b77acc580b8dd47ea7f68b581c5c49ca67d8fb`; no account product semantics were changed during acceptance. Android used `emulator-5554` (`sdk_gphone64_arm64`, Android 16 / API 36) and process restart was `adb shell am force-stop` followed by launcher start. iOS used iPhone 15 Pro simulator `DEF9E99C-0D02-4803-B457-CFB631433DFD` on iOS 17.2 with Xcode 16.2; restart was `XCUIApplication.terminate()` / `launch()`.
- Android aggregate flow passed `list → direct select → restart/default restore → rename → reorder → hide/restore → delete → restart`. Direct select changed both Home session and the Testnet `DefaultAccountPreferenceEntity`; force-stop restored the same account. Rename persisted, reorder retained the current account, hiding the current default selected and persisted the stable fallback, restart retained that fallback, restoring the hidden account did not reclaim default, delete cancellation/system-back stayed local, the last-visible guard remained enforced, deleting the true final account entered existing Onboarding, and Realm then contained zero Account / Account-Signer Reference / Signer / DefaultAccountPreference records; another restart stayed in Onboarding.
- iOS passed the same aggregate behavior on the exact target, split across small XCUITest cases rather than one monolithic harness: direct select/default restart, rename, reorder-with-current-account retention, hide fallback + restart, restore-without-default-steal, delete cancellation, last-visible guard, final delete → Onboarding → restart, modal close, and edge-swipe/back all passed. Realm snapshots independently confirmed the selected default, fallback default, restore-no-steal state, and final preference/account cleanup.
- Zero-selection recovery is production-validated on both platforms. With all active-Testnet accounts hidden while a Mainnet account stayed visible, neither platform adopted the cross-network account; the current-network Accounts recovery path exposed hidden records and Restore. With the active network containing **zero accounts** while a Mainnet visible account still existed, both platforms showed the current-network zero-account recovery state, excluded the Mainnet record, exposed `Add account`, and reached the watch-only Add screen.
- Current-main guard regression also passed: targeted selection/lifecycle suites **3/3, 27/27 tests** and Realm integration **2/2 suites, 28/28 tests**, covering unresolved `submitting`/`uncertain` delete blocking, final-visible policy, shared-signer reference-count cleanup, selection normalization and durable Realm behavior. Chinese locale was exercised with Android `font_scale=1.5` and iOS Dynamic Type `accessibility-large`; navigation/modal semantics remained usable. However Accounts/Account Detail still expose hard-coded English strings such as `Accounts`, `Identity`, `Network`, `Visibility` and `Add account`. TalkBack and VoiceOver were actually enabled and traversal gestures were exercised, but the automated focus capture was not reliable enough to sign screen-reader order. The standard remote native gates also do not yet require this aggregate S02 UI flow.
- **Maturity decision: promote S02 to L3 and record `L3 / L4 partial`; do not claim L4.** Production wiring and the cross-sub-slice account lifecycle are now proven on Android and iOS. L4 remains blocked by the localization debt, a trustworthy TalkBack/VoiceOver ordering acceptance, and making the aggregate UI/native evidence a repeatable required gate. After acceptance, emulator accessibility services, enlarged text settings and app data were restored to their pre-acceptance state.

## Stage 4 S05 Testnet Friendbot sub-slice — 2026-09-16

- Code target `373912dc0a1753692436b747b7b52c5493d48cc5` builds on merged `main@cb54987c0a053d88f3500d4b5d9edaabbdd9fc30`. The behavior spec is clean-room and fixes the product boundary before implementation: Friendbot is offered only for inactive Classic accounts on `stellar-testnet`; watch-only and protected-software accounts are both eligible because only the public account address is required.
- Network Capability owns the fail-closed eligibility policy. The Platform adapter sends only the public address to configured Friendbot, treats every non-2xx result as failure and never projects remote response bodies as product copy. Home de-duplicates in-flight requests per account, reloads the existing Balance/Horizon authority after success, preserves a localized retryable inactive state after failure, and ignores a stale completion after the selected account changes. No local balance, signer material, passphrase, mnemonic, XDR or transaction-recovery record is fabricated for Friendbot.
- Unit coverage includes Testnet/Mainnet/network/account-kind policy, HTTP success/failure encoding, inactive-panel eligibility, duplicate-disabled state and retryable localized failure copy. Local `npm run check` passes **68/68 suites, 353/353 tests**, ESLint **0 errors / 23 warnings**, provenance **382 files / 0 unapproved exact donor blobs**, and locale **138 keys**. `npm run test:realm` passes **2/2 suites, 28/28 tests** under an arm64 Node matching the installed Realm prebuild. A real macOS Node protocol smoke used a disposable random Testnet address and observed Friendbot HTTP 200 followed by the same Horizon account with native balance `10000.0000000` XLM.
- Android native acceptance is signed for the Friendbot sub-slice on a clean disposable `Fresnica_S05_Acceptance` AVD (`emulator-5556`, Android 16 / API 36). A fresh watch-only Testnet address first rendered the inactive Home with enabled Friendbot and Refresh actions; one tap changed Friendbot to disabled `Funding with Friendbot…`, then the inactive panel disappeared and the existing Balance/Horizon path rendered `XLM 10000.0000000`. A direct Horizon read of the same public address returned the same native balance, and force-stop/relaunch preserved the account while reloading that authority. A second inactive watch-only account was funded and, while that request was in flight, the user switched back to the first account; Horizon later reported the second account at `10000.0000000` while Home remained on the first account, proving stale Friendbot completion did not replace the newly selected identity or surface the second account on the first account Home. Selecting the second account afterward rendered its authoritative XLM balance. The pre-existing `Medium_Phone` / `emulator-5554` instance separately exhibited an AVD network/resolver corruption; a clean AVD resolved and launched the same APK, so that old-instance fault is retained only as environment debt.
- **Maturity decision: the Friendbot sub-slice is production-wired and Android-native accepted at L3, while aggregate S05 remains `L3 partial`.** Do not promote S05 to L4 from Android alone. The next acceptance unit is the Home/Balance aggregate closure plus repeatable iOS product-flow evidence and a required gate.

## Stage 4 S05 Home/Balance dual-platform aggregate acceptance — 2026-09-17

- Acceptance target is merged `main@ab794fa78829a66c403a9c7f00e131d35e350ca3`; no S05 product code or behavior changed during aggregate acceptance. The accepted tree already contains the L3 Friendbot sub-slice, shared Home focus revalidation, manual refresh/error recovery, and `asset-details`. Test fixtures created three disposable Testnet identities in the normal app Realm: a protected-software active account, a funded watch-only read-only account, and an unfunded watch-only inactive account. Friendbot was used only as fixture infrastructure for the first two addresses; product Friendbot UI was not re-exercised. Horizon reported native `XLM 10000.0000000` for both active identities and `inactive` for the unfunded identity.
- Android used a disposable `Fresnica_S05_Aggregate_20260917` Android 16 / API 36 AVD (`emulator-5556`) while the pre-existing `Medium_Phone` / `emulator-5554` remained untouched. Production Home rendered the protected account at `XLM 10000.0000000` with signing actions enabled; `asset-details` independently reloaded the same account/network balance. While on Asset Details, airplane mode was enabled only on the disposable AVD; returning to Home produced `Balances unavailable / Try again`, proving focus revalidation did not keep the cached balance. Restoring network and pressing `Try again` returned to `10000.0000000`. Production account switching then showed the funded watch-only account at the same balance with signing/Add-asset actions disabled, and the unfunded watch-only account in the honest inactive panel with Friendbot/Refresh entry present but not invoked. A Home pull-to-refresh also returned the same authoritative balance.
- iOS used a disposable iPhone 15 Pro simulator on iOS 17.2 with a fresh signed Debug build from the same main target. The first fixture launch stopped before persistence with `fixture-friendbot:400` because the Android run had already activated the reused Testnet addresses; the fixture was made idempotent for HTTP 400 and still required Horizon `active` before continuing. Production Home then rendered the protected account at `XLM 10000.0000000`, and production Asset Details independently rendered the same balance, public account and `stellar-testnet`. For error recovery, a temporary uncommitted transport fault injector was placed only in the test entry: the first `fetch` version was discarded after proving it did not affect Stellar SDK's axios/XHR Horizon transport; the corrected XHR-only injector made production Home render `Balances unavailable / Try again`, and disabling the fault followed by one `Try again` restored `10000.0000000`. The injector was removed and `index.js` restored byte-for-byte to main before the remaining checks. Read-only and inactive defaults were then selected only as fixture setup through the existing production default-selection helper, followed by cold launches of the original product entry: read-only rendered `10000.0000000` with signing/Add-asset unavailable, while inactive rendered the not-activated panel with Friendbot visible but untouched.
- Scope/evidence boundary is explicit. Android runtime directly proves the `Asset Details → Home focus` invalidation failure/recovery path. iOS runtime proves the same Home error/retry state machine and authoritative reload, but the focus-return fault itself was not repeated after the Simulator automation layer became unstable. The focus wrapper and Home implementation are shared React Native code, so this is sufficient for L3 production acceptance but not a reason to claim complete L4 cross-platform E2E depth. After acceptance, the disposable Android AVD and iOS simulator, temporary transport/select fixtures, screenshots and Metro process were removed; the prior iPhone 15 Pro simulator was restored to its previous Booted state, and the worktree returned to only the four pre-existing unrelated untracked architecture documents.
- **Maturity decision: promote aggregate S05 from `L3 partial` to `L3 / L4 partial`; do not claim L4.** Home/Balance availability, authoritative active/read-only/inactive states, manual/focus invalidation, retry/error recovery, Asset Details and the already-accepted Testnet Friendbot slice are production-wired with current Android+iOS product evidence. L4 remains open because this aggregate flow is not a repeatable required CI/E2E gate, iOS did not independently repeat the focus-return fault path, and trustworthy S05 dynamic-font plus TalkBack/VoiceOver focus-order acceptance is not yet closed.

## Stage 1 maintenance — Fresnica Native SDK 0.3.1 — 2026-09-16

- Base is merged `main@913b92ca028a7ffab10eed2791f3305680c2efaa` after S05 PR #45. Implementation target `e6f4098bdcfcf1700fc1546120dfce3ff97214bf` upgrades only published Native SDK consumption, compatibility pins and dedicated native gates; `66b41c67ffe6efdb4b3771efd208e5f425ab5976` changes only the Android smoke launcher from nondeterministic `monkey` to the app's declared `.MainActivity`.
- Upstream source of truth is `native-sdk-v0.3.1@984a741ab49ed5ca3eeab6da525bcacac5dd5d04`. Official SHA-256 is `2acbeb065d33abea787b0877674f6f263ea44daa9cc9a032942d46c98e0c88bb` for the Android AAR and `97545f6b5a3ab8b4fe05f0c8b7e012b4c76e9858500c373eea43fd21daa8d5be` for the Apple zip. The release's own adapter verifier accepts the local generated artifacts as RN 0.87.0 / Native 0.3.1 / Binding API 3 / adapter source 0.3.0.
- Local gates: `npm run check` **68/68 suites, 353/353 tests**, ESLint **0 errors / 23 warnings**, provenance **382 files / 0 unapproved exact donor blobs**, locale **138 keys**; Realm integration **2/2 suites, 28/28 tests** under a matching arm64 Node. iOS fresh Xcode rebuild + runtime returns `FRESNICA_PARSE_ACCOUNT_SMOKE_OK`; Android standard `npm run smoke:android -- --rebuild` on a clean disposable Android 16 / API 36 AVD returns the same marker. Both callbacks include Realm `ok`, Classic parse, `invalid-input`, external-signing bridge and SEP-53 bridge evidence.
- At this SDK-maintenance target, adapter revision `984a741...` had not yet exported native-only `verifyProtectedSignerPassphrase`; Mobile correctly kept Existing-wallet protected-signer creation fail closed rather than adding a private bridge. The later S01 prerequisite below advances the canonical adapter pin and removes that historical blocker without changing this maintenance result or promoting Stage 4 maturity. Remote PR gates remain separate evidence and must be recorded against the PR's exact final HEAD.

## Stage 4 S01 protected-signer passphrase verification prerequisite — 2026-09-16

- Base is `main@2d44dcac97472da83b7b8b0e5ea94383d983c241` after SDK 0.3.1 PR #46. Mechanism code target `32c16852d9d57575234ece9119d20297e243e654` keeps Native SDK 0.3.1 and adapter source package 0.3.0, but pins canonical adapter revision `c5eae08e84b197d534a05f02ae1a230a1e245f28`.
- Mobile adds one high-level boolean verification operation to `FresnicaSdkPort`, the required Native module contract and `ReactNativeFresnicaSdk`. It accepts only protected envelope + App Passphrase + expected signer public key. No unlock-key, mnemonic, secret, raw signer or private adapter method enters the Mobile contract.
- Canonical regeneration is independently evidenced by the upstream manifest verifier and generated binaries: Android adapter SHA-256 `22b21406d108f23d65e7c2bd67d960c66561b77dbecf53ed5c28fb97bb190268`, Apple adapter SHA-256 `ba13d945aa76e22e135bd603d0c83d5f619cd73d66749db207c58cf8b41692a2`. These consumer-built hashes record this local validation output; they are not release digests and may change with toolchain/build metadata while the pinned source/contract remains the same. The Android generated class and Apple canonical export both contain `verifyProtectedSignerPassphrase`.
- Local code gates are **68/68 suites, 355/355 tests**, ESLint **0 errors / 23 warnings**, provenance **382/0**, locale **138 keys**, Realm **28/28**. iOS and a disposable Android 16 / API 36 AVD both return `FRESNICA_PARSE_ACCOUNT_SMOKE_OK`; correct passphrase verifies, wrong passphrase maps to `invalid-passcode`, signer mismatch to `identity-mismatch`, malformed envelope to `invalid-protected-data`, and the boolean verification path does not expose sensitive material or mutate Realm/envelope. Mobile wrapper tests prove it does not call System Auth initialize/register/remove or Reveal.
- **S01 remains `L3 partial`; no maturity promotion.** The upstream safety blocker is removed and the frozen Existing-wallet behavior specification now has a production Create slice at `0eb20f7...`. Import duplicate/watch-only upgrade behavior, HD additional-account policy and aggregate Android+iOS acceptance remain separate follow-up slices.


## Stage 4 S01 Existing-wallet Create slice — 2026-09-17

- Behavior is frozen in `docs/behavior-specs/s01-existing-wallet-add-account.md` at `8e25f08...`; implementation code target is `0eb20f73bf036b5bcd89bda537308bea136be68d`.
- Existing-wallet Add Account exposes Create plus the existing watch-only path. Create verifies all unique protected signer verification targets before any generation/write; a wrong current App Passphrase leaves Account/Signer/default unchanged. A wallet with no protected signer establishes the first App Passphrase through the existing new-protection policy.
- Generated Account+Signer+reference use the existing atomic repository operation with mnemonic backup `pending`. The original slice treated explicit backup acknowledgement as the gate for selecting the new network default/current; the 2026-09-18 hardening below supersedes that product assumption with required mnemonic verification. Default-write compensation to `pending` remains unchanged.
- Existing System Auth is post-persistence only. Status lookup or signer registration failure preserves the durable account and surfaces `repair-required`; Mobile does not create a second security truth.
- Local code gates on the exact tree are 72/72 suites, 376/376 tests, ESLint 0 errors / 21 warnings, provenance 389/0, locale 165 keys, plus Realm 28/28. The shared native runtime smoke now includes the Create/restart/default chain and installs the same RN runtime polyfills as the established product-flow carrier before constructing AppServices. The first Android attempt exposed that missing carrier initialization before any Create assertion (`Horizon` module load); after the carrier-only fix, exact code commit `0eb20f73bf036b5bcd89bda537308bea136be68d` passed on disposable `Fresnica_S01_Create_Acceptance_20260917` / API 36 / `emulator-5556` with wrong-pass=`invalid-passcode`, pending restart recovery=`ok` and default restart restore=true. Native Apple Gate executes the same carrier on a simulator; Native Android Gate remains adapter/link/release-signing evidence only and is not counted as emulator evidence.
- This closes only the Create slice. Import, HD additional-account and aggregate S01 acceptance remain pending, therefore maturity stays `L3 partial`.

## Stage 4 S01 Existing-wallet Import slice — 2026-09-17

- Frozen Import behavior target is `2867dce96d22c2cddf597346913f660c799d1e2a`; atomic watch-only repository target is `c49b576a44f3a6ad1a70ad0cf7b6061652bab215`; Import Capability/shared protection orchestration is `260b10717e84be1aa59e0aa388bee303ce4ed1f7`; reachable UI/navigation/localization is `2824313894c8bd97d57db0343459c8c086d7c44e`; exact code/runtime target is `e8405af9a1c500787f45a2c99599934deba35b20`.
- Mnemonic and Stellar `S...` Import reuse the Create current-passphrase and post-persistence System Auth helpers. All unique protected targets verify before protection/write; imported mnemonic forwards language/passphrase/index; both imported signer kinds persist `backupState=not-required`.
- Same-network visible watch-only identity is upgraded in place by one repository transaction that creates only Signer + reference and preserves Account metadata. Already-signed duplicate is `account-already-exists`; hidden watch-only is `account-not-selectable` rather than an implicit S02 visibility mutation; cross-network Account identity remains independent.
- Default/current uses the existing network preference flow: durable Import is visible to the account list first, then default persistence gates current selection. A default write failure keeps the previous current/default authoritative. Sensitive recovery material stays component/Capability-local and is absent from navigation/log/error/default metadata.
- Exact code-head gates are 74/74 suites, 397/397 tests, ESLint 0 errors / 21 warnings, provenance 394/0 and locale 191 keys. Realm is 31/31 on the same product tree before the deterministic native-smoke-fixture-only amend. Disposable Android API 36 acceptance on exact `e8405af...` returns `FRESNICA_PARSE_ACCOUNT_SMOKE_OK` with wrong-pass zero-write, watch-only upgrade, duplicate rejection, no pending-backup and restart/default restore. The disposable AVD was removed and `Medium_Phone` remained untouched. Final exact-PR-head Apple runtime evidence is supplied by Native Apple Gate; Native Android Gate remains build/link/signing evidence, not emulator evidence.
- This closes only Import. HD additional-account and aggregate dual-platform S01 acceptance remain pending, so maturity stays `L3 partial`.

## Stage 4 S01 HD additional-account slice — 2026-09-17

- Frozen HD behavior target is `281bdb4c3fc34656971963acd4ffb153fc6de150`; Capability/provisioning target is `0be72adcf9ad89580ad9c7a5fefb2fefa2ed6b50`; reachable Add Account UI/localization/default-selection target is `ee26c85b24f709fa952e754e6772954b6d67ee4b`; exact code/runtime target is `b33baae27c9ff680aaff907566fbeb0ba02772aa`.
- Eligible sources are only mnemonic-backed protected signers referenced by visible current-network Accounts with `backupState=confirmed|not-required`. Pending backup, secret-backed, missing-envelope and hidden/unreachable sources fail closed. UI state contains only public source signer identity and the explicit index; Capability reloads the opaque envelope from Repository immediately before derivation.
- Mobile calls canonical `deriveMnemonicSigner` only after the existing all-unique-protected-target App Passphrase verification succeeds. It does not Reveal mnemonic material, parse opaque envelopes or add a Recovery Source persistence model. The confirmed index is explicit and constrained to Stellar's `0..2^31-1`; UI displays SEP-5 `m/44'/148'/index'`. Derived backup state inherits the source (`confirmed` or `not-required`) and never becomes pending.
- Same-network visible watch-only upgrade, already-signed duplicate rejection, hidden-account rejection, post-persistence System Auth registration/repair, and default-before-current selection reuse the Import/Create orchestration. A default write failure leaves the previous current/default authoritative while preserving the durable derived Account+Signer graph for later explicit selection.
- Exact code-head gates are 76/76 suites, 414/414 tests, ESLint 0 errors / 21 warnings, provenance 398/0 and locale 206 keys; Realm is 31/31. Disposable Android API 36 acceptance on exact `b33baae...` returns `FRESNICA_PARSE_ACCOUNT_SMOKE_OK` with wrong-pass=`invalid-passcode`, no pending backup and restart/default restore. The disposable AVD was removed and `Medium_Phone` remained untouched. Final exact-PR-head Apple runtime evidence must be supplied by Native Apple Gate; Native Android Gate remains build/link/signing evidence rather than emulator evidence.
- This closes the HD implementation slice locally/Android. Aggregate dual-platform S01 acceptance remains pending, so maturity stays `L3 partial`; PR C must not merge without the exact-head Apple/native/CI gates.

## Stage 4 S01 dual-platform aggregate acceptance — 2026-09-17

- Acceptance target is merged `main@a2b17eba8285c57b4b56f3c3cec5e817dd184e95` (PR #50 merge; parents `4849fcf98c0ee2301e68d5bde6eb0563150a1683` + `44775245c3d087b5194c572fb209b9d4bbb5a0de`). No S01 product semantics changed during aggregate acceptance. PR #50 final head had CI #388, Realm Integration #191, Native Android Gate #243 and Native Apple Gate #238 all successful; the Apple gate also completed its simulator FresnicaCore + Realm runtime smoke.
- A temporary, uncommitted acceptance carrier called the production `createAppServices`/S01 Capability paths against one isolated Realm and one wallet lifecycle: existing watch-only -> Create -> pending mnemonic backup -> close/reopen -> recover/confirm backup -> establish System Auth -> wrong current passphrase zero-write -> Import secret into a same-network watch-only account in place -> duplicate rejection -> HD derive -> persist default -> close/reopen -> remove one signer System Auth enrollment -> observe enrollment gap -> repair through the existing Security Capability. The carrier was deleted after acceptance and is not counted as a standard CI gate.
- Both platforms returned `FRESNICA_PARSE_ACCOUNT_SMOKE_OK` with `accountCount=4`, `signerCount=3`, the original watch-only Account preserved, pending-backup restart recovery=`ok`, wrong-pass reason=`invalid-passcode`, watch-only upgrade=`ok`, duplicate reason=`account-already-exists`, no pending backup after Import/HD, final default restored after restart, post-persistence System Auth registration=`ok`, a deliberately created signer-enrollment gap observed, repair=`ok`, and final enrollment `3/3` protected signers.
- Android used disposable `Fresnica_S01_Aggregate_20260917` (`emulator-5556`, Android 16 / API 36). A fingerprint was enrolled on that AVD and the aggregate domain initialization reached a real `BiometricPrompt`; one fingerprint event produced a strong-biometric success before the lifecycle completed. Two earlier attempts failed before any product assertion because the acceptance carrier lost ADB reverse during emulator reconnection and then used host Metro `8082` while RN debug resolved `10.0.2.2:8081`; the final run used the repository's established host `8081` routing. The disposable AVD was deleted afterward and `Medium_Phone` / `emulator-5554` was not used or modified.
- iOS used the iPhone 15 Pro simulator (`DEF9E99C-0D02-4803-B457-CFB631433DFD`, iOS 17.2) with a fresh **normally signed** Debug simulator build from the exact acceptance target. An initial diagnostic build with `CODE_SIGNING_ALLOWED=NO` could not access the System Auth Keychain (`-34018`) and was discarded before product acceptance; the signed build passed `codesign --verify`, Native `canUseSystemAuth=true`, and a clean-domain probe before the aggregate run. The same production System Auth domain/enrollment/repair path then completed successfully. A visible Face ID prompt was not separately observed and is not claimed as evidence. After acceptance, a Native reset probe proved `before=true -> removed=true -> after=false`, and the aggregate Realm files were removed.
- **Maturity decision: promote S01 from `L3 partial` to `L3 / L4 partial`; do not claim L4.** Create, Import and HD are user-reachable and their cross-slice same-wallet lifecycle is proven on Android and iOS. A later 2026-09-18 review found one additional semantic gap in the generated-mnemonic backup surface: acknowledgement was not verification. The hardening slice below must close that gap before the prior statement that only L4 gate/accessibility debt remains is considered current. Reveal/Export, passphrase rotation, generic app-session System Auth unlock and hardware-wallet work remain separate product IDs/slices rather than S01 aggregate blockers.


## Stage 4 S01 mnemonic backup verification hardening — 2026-09-18

- Post-aggregate review found that all generated-mnemonic Create surfaces displayed the recovery phrase and then allowed a one-tap acknowledgement to mark `backupState=confirmed`; no word/order proof was required. This is a real S01 product-semantic gap, not an aggregate-navigation defect.
- Behavior is frozen in `docs/behavior-specs/s01-mnemonic-backup-verification.md`. First-run Create, Existing-wallet Add Account → Create and pending-backup process recovery now share one in-memory verifier: hide the phrase, request three distinct word positions, allow mismatch correction, and invoke backup completion only after all requested words match.
- Process-death security ownership is unchanged: Realm persists only protected envelope + public pending metadata; fresh-App-Passphrase Fresnica Core `reveal` reconstructs the mnemonic into current UI memory, and challenge indices/answers are never persisted or placed in navigation/log output.
- Existing default/current ordering and compensation remain unchanged. Existing-wallet Create still switches default/current only after verified backup completion; a default write failure returns backup state to `pending`.
- Local current-tree verification: static gates pass with ESLint 0 errors / 21 existing warnings, provenance 400 files / 0 unapproved exact donor blobs, locale 3 dictionaries / 215 keys; full Jest is 79/79 suites and 426/426 tests; Realm is 2/2 suites and 31/31 tests under a SHA-256-verified temporary official Node 22.14.0 arm64 runtime. A fresh Android debug build from this worktree also succeeds.
- Disposable Android 16 / API 36 runtime acceptance used the production `MnemonicBackupVerification` component through a temporary non-committed entry. The initial phrase presentation showed all 12 test words; `Verify backup` then hid the complete phrase and produced three distinct requested positions (`Word 3`, `Word 6`, `Word 9`) with no expected words present in the challenge labels. Remote-command safety correctly blocked automated recovery-word text injection, so this run does not claim Android keyboard wrong→correct completion. That retry behavior is instead directly covered by the executed state/UI tests, including mismatch → edit clears stale error → corrected submit succeeds. The disposable AVD, temporary Metro resolver/entry and local artifact links were removed afterward; `Medium_Phone` was not modified.
- This hardening corrects the prior conclusion that no additional S01 product semantics remained. It does not promote S01 to L4; repeatable aggregate gating and trustworthy dynamic-font/TalkBack/VoiceOver focus-order acceptance remain separate L4 work.

## Stage 4 S30 Trustline product hardening specification — 2026-09-18

- **Scope is presentation/product hardening only.** Preserve the existing Add / Set Limit / Remove capability semantics, exact-XDR review identity, asset-code case, reserve/fee and liability checks, issuer/authorization/clawback/LP-removal rules, pre-sign ledger revalidation, shared Signing policy and Stage 2.5 pending/reconciliation/duplicate guard. Do not refactor Capability, Payment, Signing, Transaction, XDR or recovery to satisfy this slice.
- **Load failure must be recoverable in-place.** A balance/trustline load transport failure renders a localized error state with an explicit retry control wired to the same authoritative `loadBalanceSnapshot` path. Inactive and unsupported-account states remain truthful non-retryable states.
- **The complete Manage Assets surface is locale-owned.** User-visible headings, labels, placeholders, helper text, review/result copy, actions and accessibility labels use the three existing dictionaries (`en`, `zh`, `zh-TW`). Runtime ledger identifiers, asset codes, issuer/source addresses, exact decimal values, transaction hashes and Horizon result codes remain data rather than translation keys.
- **Accessibility is explicit at the screen boundary.** Interactive controls expose button/text-input roles and meaningful localized labels, disabled state is exposed where applicable, async failures have one deliberate screen-reader announcement path without duplicate live-region speech, and review/result/status content remains readable under dynamic type without fixed-height text containers that would clip localized copy.
- **UI regression evidence is required before aggregate.** Screen-level tests must cover load-error → retry, localized/a11y control contracts, Add / Set Limit / Remove affordances, passphrase fallback presentation and result-state rendering. Static styles move from `ManageAssetsScreen.tsx` into same-directory `styles.ts`; this extraction must not alter product semantics.
- **Aggregate comes only after this hardening merges.** The later S30 aggregate must independently prove Android+iOS Add → Set Limit → Remove, App Passphrase fallback, System Auth success, real Horizon state, rejected/uncertain/restart recovery and Home invalidation refresh. The already-deferred real-iPhone Native System Auth cancellation evidence is not a new S30 prerequisite and remains the shared Stage 9/release acceptance debt.

## Stage 4 S13 History cache/repository integrity — 2026-09-20

- The frozen cache/offline contract is merged at `main@b05a8757f6a27418f9df69494bafdad49f0b8973` (PR #64). This repository slice is implemented in `2c2c53b47ea793006b7d7743885bea2644953c45`, hardened at `8553fe07a69e1b3643e46c638f82661eb7d04de7`, review-fixed at `837a4ebc8f5fbf9cb67d2b2d125de93621e34053`, and finalized for cache consistency at `f3978c352e58cf81cda0954f6ad6301f0e22ed20`; Activity does not consume the cache in this slice.
- History Capability now owns a Realm-independent cache port and schema-v1 normalized snapshot contract keyed by `networkId + classic account address`. The snapshot contains only `lastSuccessfulHorizonUpdateAt`, accepted History DTOs in gateway order and validated ready details keyed by operation id. Canonical projection strips unapproved/raw Horizon fields; cursor, accepted-cursor chain, XDR and private signer/security state are not persisted.
- Memory and Realm repositories run the same contract. They preserve gateway order, deduplicate by operation id, retain at most the newest 500 entries, keep specialized and explicit-unsupported ready details, and enforce the canonical `kind ↔ operationType ↔ participant-role/identity` semantics already produced by History projection before persistence. Every persisted `occurredAt` must satisfy the same finite `Date.parse` constraint as live History projection, and a ready detail must canonically equal the retained list entry with the same operation id. They discard duplicate/details outside the retained window and reject semantically invalid, contradictory, non-ready or incompatible writes without replacing the last valid snapshot. A Capability best-effort write helper contains storage failure so a successful live Horizon result can remain usable.
- Realm v5 adds one replaceable `HistoryCacheSnapshotEntity` per network/account partition and replaces a snapshot inside one Realm write transaction. Close/reopen restores the normalized snapshot. Corrupt JSON, incompatible cache schema or invalid normalized DTO data clears only the affected History partition; another account/network partition remains readable. A direct v4→v5 integration writes and restores Account, Signer, Account-Signer Reference, Locale, DefaultAccountPreference and PendingSubmission while History starts empty.
- Account deletion clears the matching Classic-account History partition through an injected History cache port after existing deletion guards pass and before the Account record is removed. History does not depend on Account Feature. A failed cache clear aborts account deletion rather than leaving a deleted account with orphaned History cache.
- Final local gates on `f3978c352e58cf81cda0954f6ad6301f0e22ed20` passed: `npm run check` **85/85 suites and 492/492 tests**, ESLint **0 errors / 21 existing warnings**, shared cache contract **16/16 tests**, and Realm integration **3/3 suites and 51/51 tests** under the arm64 Node runtime required by the installed Realm prebuild. Every TS/TSX file touched by PR #65 also passes targeted Prettier.
- **Maturity decision: keep S13 at `L3 partial`.** This slice builds only the persistent repository substrate. It does not change Activity UI, hydrate cached data, provide offline/stale presentation, implement filter/search or explorer, or alter Payment, Trustline, Signing, Transaction, XDR or recovery. The next independent slice is **cache hydration/offline product state**.

## Stage 4 S13 History cache hydration/offline product state — 2026-09-21

- This slice starts from merged repository-integrity baseline `main@74229cdfeebc7e55b9bc33d251c71476bf5c3179` (PR #65). The hydration/offline implementation is frozen at `c20b34e3ffdb3ea965e75874e42ffd5b3925b0e3`.
- Activity now reads the matching `networkId + classic account address` Realm snapshot before the first Horizon request. Cache hit immediately produces a `source=cache, stale=true` ready state with no `nextCursor` and an empty accepted-cursor chain; an empty snapshot remains a distinct cache hit, while missing/corrupt cache falls through to the online request.
- Cached/stale list state exposes localized cached/degraded/last-updated copy in `en`, `zh`, and `zh-TW`. Horizon page-1 success replaces the visible UI with a fresh online page set and creates a new in-memory opaque cursor chain. Load-more is unavailable while cached/stale/revalidating.
- Persistence continuity is separate from the visible online page set. A successful fresh page 1 persists `fresh page 1 + continuous old cached tail` only when operation-ID overlap exists; without overlap, the snapshot becomes fresh page 1 only. Operation IDs stay deduplicated, the repository retains at most 500 rows, cached details survive only when canonically equal to retained entries, and no cursor/accepted-cursor chain is persisted.
- Horizon/cache failure semantics stay fail-safe: cache read corruption behaves as a cache miss and does not block Horizon; cache write failure is best-effort and cannot convert a successful Horizon read into product failure; online refresh failure preserves the currently displayed cached/online rows with non-blocking Retry; no-cache + Horizon failure produces an explicit offline-empty state. An authoritative inactive Horizon result clears that History partition best-effort rather than showing it again on a later launch.
- Account/network isolation is enforced twice: repository partitioning uses `networkId + classic address`, and Activity's navigator subtree remounts on that same key. Existing request-version invalidation still rejects late async completions, so a previous partition cannot overwrite the newly selected account/network. Transaction read invalidation marks current Activity stale and revalidates; it does not optimistically insert operations.
- Operation Details uses the same snapshot: a previously validated ready detail is shown immediately as cached/stale, then the exact Horizon operation is revalidated. Successful ready detail refresh is persisted only when it canonically matches the retained list entry; authoritative not-found/not-associated removes the cached detail; transport failure preserves the cached detail with Retry.
- Realm process-death evidence explicitly closes and reopens Realm, then restores list + ready detail through the product hydration helpers. Full Realm integration is **3/3 suites, 52/52 tests**. Final local product-tree gates pass **87/87 suites and 507/507 tests**, ESLint **0 errors / 21 existing warnings**, locale check **3 dictionaries / 366 shared keys**, and targeted Prettier passes for every touched TS/TSX/JSON file.
- Temporary uncommitted native runtime smoke used production `createAppServices` with a separate Realm file and no Testnet transactions. Android ran on existing disposable `Fresnica_S13_Cache_20260921` / `emulator-5556`; iOS ran on the already-booted iPhone 15 Pro simulator. Both proved real RN Realm close/reopen, list hydration, cached detail hydration, `stale=true`, and `persistedCursorRestored=false`. The carrier was removed and the standard smoke entry restored afterward; `Medium_Phone` / `emulator-5554` was not used.
- **Maturity decision: keep S13 at `L3 partial`.** This slice closes cache hydration/offline product state only. It does not claim filter/search closure, explorer completion, screen-reader focus-order depth, or dual-platform aggregate acceptance. The next independent slice is **current-loaded-set filter/search**.

## Stage 4 S13 current-loaded-set filter/search — 2026-09-21

- This slice starts from merged hydration/offline baseline `main@02e309b8c49e9badd6940ea9acd5ad64219da9ec` (PR #66), whose tree is identical to reviewed head `e7ba6033777a157cf5f253d1236c7c11a9369d42`. The filter/search implementation is frozen at `925cd5f76dd9a7d096c8205f31a118b7b6fd08e7`.
- Activity now exposes a dedicated Trustlines filter for ordinary issued-asset `change_trust`; unknown/unsupported operation families remain under Other. Search is case-insensitive and limited to the currently loaded set, covering localized display title/primary/secondary copy, transaction hash, operation id, normalized participant identities/base accounts, and asset code/issuer.
- Search/filter do not trigger pagination or any Horizon full-history query. Cache hydration, page-1 revalidation and explicit manual load-more all feed the same in-memory `state.entries`; the existing query is reapplied after each state update. A no-match state can still expose explicit Load older when a fresh online cursor exists, but it never auto-loads another page.
- Query state resets only when the Activity network/account partition changes. The same account can open Operation Details and return without losing search/filter, and refresh/revalidation does not clear the query. A genuinely empty loaded history remains distinct from a non-empty loaded set with zero query matches.
- `en`, `zh` and `zh-TW` add the Trustlines filter plus explicit search accessibility label/hint. Screen-level regression tests verify accessible controls, zero History I/O from search/filter input, current-loaded-set filtering, partition reset, no-match vs true-empty behavior and manual load-more continuity.
- Final local gates on the frozen code commit passed: `npm run check` **89/89 suites and 513/513 tests**, ESLint **0 errors / 21 existing warnings**, architecture/provenance/alias checks all pass, and locale check reports **3 dictionaries / 369 shared keys**.
- **Maturity decision: keep S13 at `L3 partial`.** This slice changes no History cache schema, persisted cursor semantics, explorer behavior, transaction flow or recovery semantics. It must receive independent review and merge before **explorer/product hardening** starts; dual-platform aggregate acceptance remains later.

## Stage 4 S13 explorer/product hardening — 2026-09-21

- This slice starts from merged filter/search baseline `main@9aaef8cd09ceeaea1e1c70c88c4720da2833ac51` (PR #67). Explorer ownership/failure/localization/accessibility policy is frozen in `890c4f4ff52f23c4daa53fb5c2c8ee7c3a0054dc`; implementation is frozen at `71241968de1c16dd2fc3daf33758d8bde3a36047`.
- Network Capability exclusively validates a 64-character hexadecimal transaction hash and maps only `stellar-testnet` / `stellar-mainnet` to the frozen Stellar Expert HTTPS transaction prefixes. Unknown/custom networks and invalid hashes produce no action; History DTOs carry no explorer URL.
- Platform owns the external-navigation side effect behind an injected opener and passes the trusted URL to React Native `Linking.openURL` unchanged. Open rejection propagates to Activity; Platform does not rewrite, fall back to another explorer, copy to clipboard or embed a browser.
- Operation Details renders localized unsupported-type / unsupported-shape warnings plus the read-only explorer action. Opening is single-flight with disabled/busy accessibility state. Failure stays on the same detail, preserves cached/online History state and action, shows localized inline error, announces the error for assistive technology and permits retry. Raw URL/platform error text is not presented.
- Activity's shared Retry state now exposes explicit accessibility button role/label. Explorer/warning/failure layouts use flexible height, so new copy is not clipped by fixed-height containers. New copy exists in `en`, `zh`, and `zh-TW`; screen-level regression covers trusted projection, hidden unsupported projection, duplicate-open guard, external-open failure, unsupported-shape warning and existing retry behavior.
- Final local gates on the frozen implementation pass `npm run check` **92/92 suites and 526/526 tests**, ESLint **0 errors / 21 existing warnings**, architecture/provenance/alias checks green, and locale check **3 dictionaries / 374 shared keys**.
- **Maturity decision: keep S13 at `L3 partial`.** This slice adds no cache schema/cursor changes and no Payment, Trustline, Signing, Transaction, XDR or recovery semantics. It requires independent review/merge before **dual-platform aggregate acceptance**; no aggregate evidence is claimed here.

## Stage 4 S13 dual-platform aggregate evidence — 2026-09-22

- Aggregate evidence target is merged `main@bb7a24d33951db4b59e4ae7968fd95766769e59f` (PR #69 merge), whose tree is byte-for-byte identical to independently reviewed URL-compat head `cc1578f9f724f4c2fcd5b75454b2f76149837c6e`. PR #69 fixed only the React Native URL compatibility rule that pending `searchParams` must survive Stellar SDK pathname/host/protocol rewrites. The earlier pre-fix aggregate attempt that lost `order=desc&limit=20` is retained only as defect-location evidence and is **not** counted toward the current post-fix evidence set.
- A temporary uncommitted aggregate carrier mounted the real `ActivityScreen` with production providers while using production `createAppServices`, `StellarSdkGateway`, Horizon, Realm History cache, History capabilities and Network explorer policy. It read one public Testnet fixture source, `GAKY5ZANXVC2XISTCRQC64STCMSACBMF2ZEVFRRLJRUJKFZH2HLPADO6`, whose fixture transaction hash is `d283429bbc33b1f83c8c9b678bfb70431d0be58f4617247403b0bfe959501bc9`. No account secret, signer material, passphrase, XDR or private data was emitted.
- Both Android and iOS loaded the latest page 1 with **20** entries and a fresh opaque cursor `20581977203687429`, then loaded **5** older entries from page 2. Page 1 contained payment, create-account, ordinary issued-asset change-trust and explicit unsupported `manage_data`. The current-loaded-set filter counts were Payments 1 / Accounts 1 / Trustlines 1 / Other 17. Search matched the fixture hash, asset code `AGG` and issuer participant without triggering another History query.
- Detail reload used the production single-operation endpoint. Payment returned sender/recipient participants, create-account returned funder/created-account, change-trust returned trustor/issuer, and the unsupported operation remained explicit with no invented participants. Network explorer projection produced only the trusted Testnet Stellar Expert URL for the valid 64-hex hash; invalid hash/custom network projected no action. A carrier-only first-open rejection proved the non-blocking failure path, then retry dispatched the same trusted URL through the production Platform opener.
- Cold process restart on both platforms restored the network/account-scoped Realm cache with **25** retained entries covering all four operation families and preserved last-successful-Horizon-update time. Android retained four validated ready details; iOS retained three, including a cached change-trust detail used by offline acceptance. Other-account and other-network partitions remained absent, and persisted snapshots exposed no cursor field or accepted cursor chain.
- In the offline phase, both platforms mounted the real Activity surface with a transport-failing History gateway while retaining the production Realm cache. Both reported 25 cached entries, a usable cached detail and explicit online failure without clearing the snapshot. Android's actual UI hierarchy additionally exposed `Cached activity`, degraded refresh copy, `Last updated …`, Retry, and retained payment/create-account/change-trust/unsupported rows. iOS ran the same real Activity surface and dependencies; exact internal Simulator accessibility-node/VoiceOver order is not claimed because the available platform tooling cannot export trustworthy focus-order evidence.
- Android reconnect is accepted as product evidence: the real offline Activity surface exposed the degraded cached state and Retry, reconnect reloaded page 1 at 20 entries with the fresh cursor, preserved the continuous 25-entry cached tail, advanced last-updated and survived another cold restart with no persisted cursor. The iOS boundary is different. Its first reconnect loaded page 1 at 20 entries but observed `cache.present=false` in-process; the later deterministic rerun proved `page1=20`, `cacheWrite=true`, a 25-entry cache, advanced last-updated and cold-restart persistence only by directly exercising the production History/Realm helpers after disabling duplicate Activity network effects. That iOS helper path is retained as diagnostic capability evidence and is **not** counted as Activity effect/Retry product-flow closure.
- A narrow iOS follow-up then attempted only the missing product sequence: `offline cached Activity → page Retry → revalidation → cold restart`. The 25-entry cursor-free Realm seed and real cached Activity mount were reproduced, but the current iOS Hermes runtime reported `typeof Intl.NumberFormat.prototype.formatToParts === "undefined"`. Rendering an Activity row entered a LogBox `Render Error` at `src/locale/localization.ts:117`, so no trustworthy page Retry/tap sequence could be completed. This run is blocker evidence only; it does not upgrade the earlier helper reconnect into product acceptance. The localization/runtime compatibility issue must be fixed in an independent narrow PR before rerunning only the missing iOS product path.
- All temporary carrier/server and instrumentation files were removed and the production `index.js` restored. Callback evidence remains local under `/tmp/s13-aggregate-events-final.jsonl` and `/tmp/s13_ios_retry_events.jsonl`; no carrier or fixture generator is committed. The unchanged product tree passes `npm run check` at **92/92 suites and 528/528 tests**, ESLint **0 errors / 21 existing warnings**, with architecture/alias/provenance/locale gates green. PR #69's CI, Android native, Apple native and Realm gates were also 4/4 successful; those gates do not substitute for the missing iOS product-flow evidence.
- **Maturity decision: keep S13 at `L3 partial`.** Android closes the frozen aggregate chain and the valid iOS page/pagination/projection/cache/offline/helper evidence is retained, but dual-platform product acceptance is incomplete until the iOS Activity render compatibility blocker is fixed and `offline cached Activity → page Retry → page-1 revalidation → cold restart` is accepted with 20-entry page 1, a fresh cursor, advanced last-updated, 25 retained entries and no persisted cursor. No History schema/cursor, Payment, Trustline, Signing, Transaction, XDR or recovery semantics changed during aggregate work.

## Stage 4 S30 dual-platform aggregate acceptance — 2026-09-20

- Acceptance target is merged `main@0e84fd5638010887a6687b371047452fa830fdd0`, the PR #59 merge whose tree is byte-for-byte identical to independently reviewed fix head `e377aa7cb61ad283ca09a8d1514d181f63a7a6d6`. PR #59 corrected only the Horizon adapter rule that an omitted `is_clawback_enabled` means `false`; asset identity and authorization fail-closed checks stayed unchanged. The earlier pre-fix `MiXeD` Add transaction is retained only as defect-location evidence and is not counted as final aggregate acceptance.
- Fresh iOS and Android Testnet sources independently ran production `createAppServices`, Trustline Product Flow, exact-XDR review, Realm pending state, Fresnica signing, Horizon and shared reconciliation. On both platforms Add preserved mixed-case `MiXeD`, first returned `passphrase-required`, then submitted with App Passphrase authorization, and the post-#59 production Horizon read successfully loaded the new trustline at limit `708269837873.6765000`. iOS Add hash is `bf90cb756c7958c343f460c2dfb47b20739d0f783cacc396fe33597f715165ca`; Android Add hash is `133544eec13a1403561ac9c55615b88d361d118cbb47c63ba782902f6fbaa64e`.
- Both platforms then enabled the production System Auth domain and submitted Set Limit through `authorization=system-auth`. A real buying liability of `5.0000000` blocked a requested limit of `4.0000000` as `trustline-limit-below-commitment`; after clearing the offer, limit `100.0000000` was confirmed by Horizon. iOS Set Limit hash is `84ac1d190fca1cefca942fa11c8beda6c9e31dc7cf0902583e0ea36c98b29fc0`; Android is `324013c30cf3ac7e828d10c9d87eee44dafc3cdacf9770417b677f90b0be8ecb`. A deliberately stale reviewed XDR was deterministically rejected as `tx_bad_seq` on both platforms without mutating the confirmed limit.
- Remove stayed fail-closed for a real non-zero issued balance and for a real held liquidity-pool share, then succeeded after both conditions were cleared. The LP path used actual Testnet pool deposit/withdraw fixture transactions while the product Remove itself stayed on the production Trustline path. iOS Remove hash is `f913b3a96f7d0dd0e4a153f9fccd5fd2249c3b9bee66d1c31bd57ab79ae33142`; Android is `5bcfb2d263e2d890efa7b136fbf3bcc56e45b909279794950f42e887720066ac`. Horizon then reported `MiXeD` absent.
- A second fresh trustline `UnCt` exercised the existing test-induced uncertain carrier: Horizon accepted the real signed transaction while only the temporary transport projection returned `uncertain`. Realm durably stored that exact hash as unresolved, authoritative Horizon reads already showed the trustline, and a real process replacement/cold launch reconciled the same hash to `confirmed` without another sign or broadcast. iOS recovered `a6e1a93d7a0dd281684cfeb86e689bf4d536b118633cb8e3dba200de3b0fb28e`; Android recovered `b701e48b950524f91aee06f8938a8554ac5b2e37242e40033d7d6c99ebfdf85b`.
- Android additionally proved five cryptographic Native BiometricPrompt successes on a disposable API 36 AVD with an enrolled fingerprint; iOS independently completed the same System Auth success paths with the disposable iPhone 15 Pro / iOS 17.2 simulator and enrolled Face ID. The previously deferred real-iPhone System Auth cancellation observation remains Stage 9/release debt and is not reclassified as an S30 blocker.
- Product-surface evidence used the restored production entry after transaction acceptance. Submitted/uncertain results incremented the ledger-read invalidation revision, and the restored Android Home then showed the real Horizon-backed `UnCt balance 0.0000000`; removed `MiXeD` did not reappear, so the acceptance does not rely on a local optimistic trustline list. A separate temporary presentation carrier rendered the production `ManageAssetsScreen` with the same App providers and production dependencies only: after the JS bundle was already running, an unreachable system proxy forced its real Horizon load into `Unable to load trustlines`; clearing the fault and pressing the screen's own `Retry` restored `UnCt`, balance `0.0000000`, limit `708269837873.6765000`, Set Limit and Remove in one retry.
- Production Settings changed locale to Simplified Chinese and the real Manage Assets surface rendered `管理资产 / 添加资产 / 资产代码 / 发行方 / 我的资产 / 设置限额 / 余额 / 限额 / 移除`. On Android `font_scale=1.5`, the same screen reflowed without losing its inputs or `UnCt` Set Limit/Remove controls. TalkBack was genuinely bound with spoken feedback enabled; the S30 screen exposed meaningful focusable labels including `资产代码`, `发行方`, `设置 UnCt 的限额` and `移除 UnCt 信任线`, and accessibility focus remained in the active Fresnica window across basic next-item traversal. The release TalkBack service does not expose its current node hierarchy, so exact focus ordering or exact spoken utterances are deliberately **not** claimed as closed; iOS VoiceOver/focus-order depth is likewise still open.
- Post-acceptance gates on the unchanged product tree passed: `npm run check` completed **82/82 suites and 457/457 tests** with zero lint errors, and Realm integration completed **2/2 suites and 31/31 tests** under an arm64 Node runtime matching the arm64 Realm native prebuild.
- **Maturity decision: promote S30 from `L3 partial` to `L3 / L4 partial`; do not claim L4.** The frozen Add / Set Limit / Remove, App Passphrase fallback, System Auth success, authoritative Horizon state, deterministic rejection, uncertain/restart recovery, Home re-read, load-error Retry, locale, dynamic-font and basic screen-reader evidence is now current on the post-#59 tree. L4 remains blocked by converting this aggregate into a repeatable required CI/E2E gate and by trustworthy platform-level screen-reader focus-order depth, especially iOS VoiceOver. No new Capability, Payment, Signing, Transaction, XDR or recovery semantics were introduced by acceptance.

## Stage 4 S07 dual-platform aggregate acceptance — 2026-09-18

- Product acceptance target is merged `main@a921635ed81c5d5557c90b5daac630ba5c65f682` (PR #53 merge). Aggregate acceptance executed against the unchanged merged product tree. Temporary carrier files were not committed and were removed after validation. The final evidence PR changes documentation only; no S07 product code, memo semantics, exact-XDR binding, signing policy, submission policy or recovery behavior changed during aggregate acceptance. PR #53 final head `89a8a8d...` had CI #399, Realm Integration #202, Native Android Gate #254 and Native Apple Gate #249 all successful.
- A temporary uncommitted aggregate carrier used production `createAppServices`, Realm, Fresnica Native SDK, Balance, `buildSendReview`, `submitSendReview`, Horizon/Testnet and the shared transaction reconciliation coordinator. It created one fresh protected source per platform, funded it through Friendbot as fixture infrastructure, exercised real Testnet writes, and deleted/restored all carrier files afterward. Callback output was restricted to public addresses, memo projections, statuses and transaction hashes; mnemonic, App Passphrase, protected envelope and XDR were not emitted.
- Android used disposable `Fresnica_S07_Aggregate_20260918` (`emulator-5556`, Android 16 / API 36) while `Medium_Phone` / `emulator-5554` remained untouched. Text review preserved semantic surrounding whitespace and the first authorization attempt returned `passphrase-required`; the second stage submitted with `authorization=passphrase`. ID reviews canonicalized `0007 -> 7` and `0008 -> 8`; the first real submission succeeded and the intentionally stale second XDR was deterministically rejected by Horizon as `tx_bad_seq`. Hash review canonicalized uppercase input to lowercase 64-hex and submitted with `authorization=system-auth`. A real System Auth cancellation returned Native `user-cancel`; retry remained usable and submitted through System Auth. A final real Horizon-accepted write was projected by the test-only transport wrapper as `uncertain`, persisted as unresolved, survived force-stop/relaunch, and the fresh process reconciled the same hash to `confirmed` without signing or broadcasting again.
- Android public transaction evidence includes Text `a13480de...`, ID submitted `d0e1a246...`, deterministic rejected `b9e1e430...` (`tx_bad_seq`), Hash/System Auth `7ea1071d...`, post-cancel retry `9f660bac...`, and uncertain/restart-recovered `8d69df34...`. The disposable AVD was deleted afterward.
- iOS used a disposable iPhone 15 Pro / iOS 17.2 simulator and a fresh current-tree normally signed Debug build. A stale DerivedData app that lacked `verifyProtectedSignerPassphrase` failed before product assertions and was discarded. The fresh build proved the same Text passphrase fallback, ID canonicalization plus real `tx_bad_seq` rejection, Hash System Auth success, real Testnet submitted outcomes, durable uncertain state and same-hash cold-start reconciliation to confirmed. Public evidence includes Text `28d02e19...`, ID submitted `438f6229...`, rejected `78551819...`, Hash/System Auth `5f718fa8...`, and uncertain/recovered `5e5a4642...`.
- The iOS simulator did **not** provide trustworthy native cancellation evidence. LocalAuthentication completed the System Auth signing path without a stable user-visible cancellation window; Escape, Home/backgrounding and simulated non-matching Face attempts did not produce `user-cancel`. The carrier therefore recorded an explicit `system-auth-cancel-gap` rather than faking success. Android native cancellation plus shared JS/native cancellation mapping tests remain valid, but they are not a substitute for an iOS-native cancellation observation.
- After cleanup, the disposable Android AVD and iOS simulator were deleted, the prior iPhone 15 Pro simulator was restored to its prior Booted state, `index.js` returned to the product entry, and the acceptance carrier/server/probe files were removed. Current branch guard then passed `git diff --check` and full `npm run check`: 81/81 suites, 447/447 tests, ESLint 0 errors / 21 existing warnings, architecture/alias/provenance/locale gates green, provenance 405 files / 0 unapproved exact donor blobs, and 3 locale dictionaries / 237 shared keys.
- **Maturity decision: keep S07 at `L3 partial`; do not promote to `L3 / L4 partial` yet.** Android closes the requested aggregate runtime matrix, and iOS closes Text/ID/Hash, App Passphrase fallback, System Auth success, submitted/rejected/uncertain and restart recovery on the current build. The remaining aggregate blocker is direct iOS-native System Auth cancellation/retry evidence, preferably on a real iPhone or another environment that exposes a cancellable prompt. Once that narrow gap closes, maturity can be reconsidered independently. L4 would still require a repeatable required aggregate gate plus trustworthy dynamic-font and TalkBack/VoiceOver focus-order/tap-driven UI acceptance.
- **Scheduling decision — 2026-09-18:** no real iPhone is currently available, so the missing iOS-native cancellation/retry observation is explicitly deferred to Stage 9 / release acceptance rather than simulated or inferred. This deferred evidence blocks S07 maturity promotion and final release sign-off only; it does not block S30 Trustline or S13 Activity work. Before any release candidate is signed off, a real iPhone must demonstrate `cancel → user-cancel → pending=0 → retry → submitted`. Payment, Signing, Transaction, XDR and recovery behavior must not be modified solely to satisfy this evidence gap.

## Current milestone security / release evidence

- S04 `6a19346`: reachable Security Settings now requires an explicit second confirmation before disabling System Auth; cancellation paths do not call Native remove, in-flight confirm is de-duplicated, and Native failure preserves the truthful enabled state. This slice used no donor implementation; provenance is `none / Fresnica security requirement`. S04 is therefore `L3 partial/blocker`, not L4, because app-session unlock and other security/privacy sub-behaviors remain incomplete or upstream-blocked.
- Release-critical S04 `50d8653`: Android release no longer references `signingConfigs.debug`; missing/partial credentials fail closed from the actual release task graph. A temporary local PKCS12 successfully signed `assembleRelease`, and `apksigner` verified `CN=Fresnica Local Release Gate` rather than Android Debug. No production keystore or password was created, persisted or committed.
- Final local milestone validation target `f49dc50`: `npm run check` 56/56 suites and 284/284 tests, `npm run test:realm` 17/17, ESLint 0 errors / 28 warnings, locale dictionaries 98 keys; fixed-commit provenance regeneration had zero ledger drift. Real Android Testnet recovery used exact hash `fc75bde872216a89d8fa867269a7ee2fd40d652d4a93e58f256d7c33c381fecc` across process replacement PID 8360 → 8525, and both Android/iOS standard native gates passed. Remote CI was not yet recorded because the branch remained 11 commits ahead of origin.
- Android Application ID remains `com.fresnica.mobile`, production release credentials are not provisioned, and iOS distribution identity is not frozen. Therefore Stage 9 remains incomplete even though the debug-signing fallback merge blocker is closed.
- After `b5a3be6` was pushed, Stage 0A target-tree audit found 21 exact donor presentation PNG blobs plus donor-port presentation helpers in the rewrite lineage. Direct merge of `rewrite/stellar-source-parity` to `main` is therefore prohibited even after those files are deleted from its tip: the historical blobs would remain reachable through the merge. The approved path is a clean integration branch from `origin/main` carrying only the final remediated tree, followed by full revalidation and a normal `integration → main` merge.
- Remediation evidence: `36d306f` removes the donor presentation trees and converts Shell/Home/Settings to neutral functional presentation; `bd916c5` adds the fixed full-tree collision/marker gate and Fresnica-owned debug key. On the remediated rewrite tip, `npm run check` is 56/56 suites and 284/284 tests, Realm is 17/17, ESLint is 0 errors / 23 warnings, and target-tree collision is 0 unapproved exact blobs with only the pinned RN 0.87 `.xcode.env` exception. These are pre-integration results only.

## Gate rules

- A Feature PR must name at least one stable `Sxx` ID or add a reviewed new ID before implementation.
- `Adopt` never means source-copy permission. Direct migration is separately controlled by `docs/provenance/donor-source-ledger.tsv` and an approval record.
- `Exclude` applies only to the explicitly excluded donor behavior; it does not remove adjacent Fresnica requirements.
- A row reaches L4 only with the execution-plan integration/native/E2E evidence, not by route/file existence.
- New behavior discovered under execution-plan §7, §10 or later audits receives a new stable ID rather than being hidden inside a Stage bullet.
- Stable IDs are append-only. Do not renumber existing rows when a missing behavior is discovered; S30 was added for this reason.
- Evidence must identify the exact commit, platform/device, command or scenario, date and result. A historical green run is not current-head evidence.

## S05 and S13 account data lifecycle maintenance

- Trace: S05-LC1 / S13-LC1, App readModels + Balance/History display reads; base main `589a75ba5a97b305b94b15b7aff6be62067c8bc9`.
- Phase 0 passed; reuse Phase 2a/2b. Decision: Adopt lifecycle recovery behavior / Adapt to Fresnica boundaries / clean-room implementation. Specification: `docs/behavior-specs/account-data-lifecycle.md`.
- LC1 merged through PR #111 (`2452623`) after independent APPROVED review of `88f6ee5` (P1/P2/P3 all zero). It provides independent foreground/network read invalidation, first-online recovery, display-only request gating/coalescing and stale-response rejection. No Realm schema or transaction authority changes; device evidence remains required.
- S05-LC2 merged through PR #112 (`be96178`) after independent incremental APPROVED review of `8e6b167` (P1/P2/P3 all zero), remote CI 134 suites / 1028 tests. It provides normalized network/account Balance snapshots, Home/Asset Details freshness and retry, Realm v6 migration and deletion cleanup. Transaction paths retain the live loader; device acceptance remains pending.
- S05-LC3 / S13-LC3 merged via PR #113 (`ea007d8`), independent review of `6398645` APPROVED (zero findings), CI 137 suites / 1074 tests. It provides App-owned selected-account foreground Effects, handshake revalidation, dirty read follow-up, fallback polling/reconnect and silent-stream checks. Capability defines the public port; Platform owns XHR/REST I/O; strict App scopes own lifecycle/selection. No schema, secrets or ledger-write authority changes. Live Testnet network integration used a Node XHR shim; Android/iOS native receipt/latency are still pending. LC5/LC6 consumer integration/acceptance remain planned. No product-row maturity promotion or all-account/background-push claim.

- S05-LC4 / S13-LC4 merged via PR #114 (`288f5ca`), review of `c2c3088` APPROVED (P1/P2/P3 zero), CI #567 passed: App-owned public node verification/deadline/backoff/Retry-After and endpoint generation, shared Effects backpressure, bounded post-submit read convergence through existing hash-bound recovery. Original SDK preparation/signing/broadcast authority is unchanged. Typed failure port and abortable HTTP adapter stay in Capability/Platform; no donor code, schema or dependency changes. Full check 141 suites / 1122 tests and Android/iOS JS bundles pass; public Testnet GET-only existing-transaction verification passes. Native/new-submission acceptance remains pending; no maturity promotion.

- S09-LC5 / S14-LC5 / S15-LC5 merged via PR #115 (`6b1f210`), exact-HEAD review of `20b9a0d` APPROVED (P1/P2/P3 zero), CI 143 suites / 1138 tests: App-owned cold/warm intake readiness and active-request deduplication, runtime/request resolution isolation; focused/foreground/non-offline catalog revalidation, same-source session snapshot retention and provider replacement; website consent/callback cleanup. Clean-room, reuse existing Request and external URL authority, no schema/dependency/native/transaction changes. Full check 143 suites / 1138 tests, Android/iOS JS bundles pass. Native acceptance pending. Registry/metadata/icons/claimable/resolver caches, configured remote catalog TTL, dynamic theme, embedded browser and Push remain with their owning contracts/slices; LC5 overall is not complete.

- S05-LC6 / S13-LC6 aggregate readiness candidate on `main@6b1f210`: existing lifecycle + node verification + Balance/History display/cache integration covered by deterministic initial offline→online, pending A→background→B recovery, and wrong-network→verified-endpoint tests. A real Realm v6 integration verifies combined Balance/History partitions, offline no-read, online A revalidation, and deletion of A while B survives reopen. Additional production-wired aggregate regression checks connect selected-account Effects/committed selection to active Balance/History read coalescing, node Retry-After/fail-closed recovery, and original-hash post-submit public convergence. No product authority/schema/native/transaction changes; these are automated repository/Realm integration evidence only. Android/iOS actual receipt, process-restart, recovery and accessibility acceptance remain NOT RUN (see `docs/test/lc6-aggregate-acceptance.md`). Independent exact-HEAD review still required.

### S24 current-node health and retry (2026-10-27)

- Settings exposes the current shared node-read session endpoint and live checking/healthy/cooldown/wrong-network/paused/closed states through a Network capability diagnostic port. Retry forwards to the existing runtime and preserves server cooldown. It does not certify signing/submission connectivity.
- Clean-room Adapt behavior record: [S24 current-node health](behavior-specs/s24-current-node-health.md). No donor source/resources copied. Node mutation/activation remains gated on future authenticated Developer Mode; no change to network/account/signing/recovery authority.
- S24 remains L1 pending native product-flow acceptance. Unit/repository results are reported in the PR; no simulator, real-device, native accessibility or Stage 9 System Auth acceptance is implied.

### S04/S24/S25 shared authentication and network-session candidate

- Candidate branch `feat/shared-auth-network-foundation-2026-10-27`, base `main@a795e440fdc10ff7007a300d3c885d1c6a2c2435`. Phase 0 passed; reuse carriers 2a/2b/2c; clean-room Adapt of Stellar Advanced/Network/Add RPC/node-management behavior. [Specification](behavior-specs/shared-auth-network-session.md).
- Shared sensitive-setting verification rejects zero protected signers, changed signer inventory and cancelled/background outcomes. It creates no signing/unlock token. Generic biometric app-session unlock remains upstream-blocked.
- Dedicated public-only network preference Realm avoids changing the concurrently edited wallet schema. Immutable profile/session binds public reads, Effects, recovery, Send, Trustline, Request, Swap quote/preflight/submit. Retirement rejects old SDK/gateway calls/results; transitions block active native/broadcast work and unresolved cross-network submissions, but permit verified same-network recovery nodes.
- Mode-gated node add/test/select/delete, selected-node fallback, verified Mainnet-before-disable and legacy-wallet explicit choice gate are implemented as a candidate. Accounts, caches, defaults and original pending transaction hashes retain their partitions. Fixed Testnet helpers are explicit.
- `npm run check`: 162 suites / 1292 tests, lint 0 errors / 31 existing warnings; dedicated Realm integration 2 tests passed. JS bundle evidence is supplemental with a temporary shared-dependency Metro config. Native build/product-flow/dynamic-font/VoiceOver/TalkBack acceptance NOT RUN; Work exact-HEAD review and remote CI pending. S04 remains partial/blocker; S24 remains L1; S25 logs/export remain incomplete.

### S23/S24/S25/S26 settings entry and network closure candidate (2026-10-28)

- Base main `651bf7b9eceff4f004bcebbba9de6e7e224c383e`, branch `feat/settings-network-closure-2026-10-28`. Clean-room Adapt of fixed Stellar General/Advanced/Network behavior; no source/resource reuse. [Element/action contract and evidence](behavior-specs/s23-s24-settings-network-closure.md).
- Settings now routes General→Language and Advanced→warning/authenticated Developer Mode/Network, with existing Application Security and Network authority. Bootstrap retains combined controls; normal Network shows nodes only. About uses runtime network; settings footer no longer claims fixed Testnet.
- This candidate supersedes earlier route-readiness notes for these entries, not historical validation records. General preferences, release/device metadata, logs/tools, generic app unlock and complete native/accessibility matrices remain incomplete. No S24 L4 promotion; no wallet schema, transaction, Swap or dApp authority changes.

- 2026-10-29 #129 correction: retire network authority immediately, dispose Realm with its App owner after old navigation unmount, and present loading/error outside the native navigation tree. Grouped endpoint/radio/action rows and AppModal confirmation replace appended forms. Six Android consecutive switches passed after the full correction; final visual/auth checks and unperformed matrices remain in the linked behavior record. The first four-cycle attempt froze on cycle five and is not acceptance proof. No L4 promotion.

- #129 S04/S05/S13/S24 empty-network shell correction: switching to an empty/all-hidden account partition retains tab roots; Home/Activity show explicit current-network empty states, account recovery remains reachable, and Actions has no account identity or dispatch authority. 168 suites / 1354 tests and Android empty-Testnet tabs/child-back/restart/Mainnet-return acceptance passed; all-hidden/eligible-shell transitions have unit coverage; native create/unhide, iOS/device/accessibility remain pending. No maturity promotion.

- Account/network parity re-audit (S01/S02/S04/S05/S07/S10/S13/S14–S18/S24/S30): fixed Stellar keeps Classic wallet identity and selects per-network ledger details; current network-row filtering and unwired Home entry leave original task 3 incomplete. Evidence/risks/exit matrix are in `behavior-specs/shared-auth-network-session.md`, final section. Main `f8f4c6ae83867f37b5601ba198540cc587694928` includes #128/#130/#131; integrate before runtime changes to #129. No account/signing/storage code, maturity level or old test outcome is changed by this audit.


- #129 Classic account/network continuity implementation (S01/S02/S04/S05/S07/S10/S13/S14–S18/S24/S30): integrated main `f8f4c6ae83867f37b5601ba198540cc587694928`; Application-scoped Classic network contexts preserve stored identity/metadata/Signer references and legacy duplicate rows, global eligible selection survives switching, and deletion checks all-network pending before supported-network cache cleanup. Home chooser/confirmation shares the Network capability. Normative upstream network isolation remains; no storage/schema/secret migration or donor code copy. `npm run check`: 182 suites / 1440 tests; focused real Realm: 2 suites / 5 tests. Native evidence/remaining gaps are recorded in `behavior-specs/shared-auth-network-session.md`; exact-HEAD Work Review and product acceptance remain separate. No maturity promotion.


- #129 S04/S24 Home network panel parity: fixed Stellar element-role audit now includes network summary/radios, expanded endpoints, active/manual health, test/custom-remove/default controls and inline add with use-now choice. Existing verified Network capability and Developer Mode policy remain authoritative; unavailable saved custom defaults fall back consistently to policy-allowed built-ins (Work P2 on a7ba188). 182 suites / 1445 tests and isolated Android reject/cancel/Mainnet↔Testnet/close checks passed. Full soft-keyboard, real custom-node native success matrix, iOS/device/accessibility remain pending; current exact-HEAD review required. No maturity promotion or new execution numbering.


- S05/S06/S13 silent display refresh maintenance (base `4a96f66e0050ed881ed037a2c48acd3217ed5d2a`, after merged #132): shared Balance reads preserve accepted active/inactive display and buttons while revalidating; Home hides routine refresh status/timestamp; History list/detail rereads preserve unchanged content and loaded pagination. Real failures, cache-only gating, Friendbot request freshness and live transaction preparation remain authoritative. Behavior and evidence boundaries: `behavior-specs/account-data-lifecycle.md`, final section. Full local check: 184 suites / 1490 tests; no new native/device acceptance or maturity promotion; current exact-HEAD Work review pending.

S13 Slice 5c merged via #157 (`d1585ac1ecea0dfd081de5f8528c6289ffa92e91`).
Slice 5d candidate adds operation-only account data history (name, no content or
add/update/delete inference), specified in `behavior-specs/s13-account-data-history.md`.
Current maturity and native acceptance remain unchanged; other classic families,
failure/visibility, constructor variants, amount enrichment and imagery stay open.

S13 Slice 5d merged #158; Slice 5e candidate covers remaining classic controls
(account merge/options/revoke/inflation) under `behavior-specs/s13-classic-control-history.md`.
No native acceptance or maturity promotion. Constructor/effects/visibility/images
remain the next slices in the continuous Activity completion round.

Slice 5f corrects the earlier create-address assumption and adds constructors;
`behavior-specs/s13-contract-constructor-history.md` supersedes the older creation identity contract.
Horizon address is the deployer, never proof of the newly created contract ID.
Slice5e classic controls merged #160. No native/maturity promotion.

S13 constructor/create-identity fix merged #161. Slice6 failed history/technical
visibility candidate uses `behavior-specs/s13-failed-visibility-history.md`;
known false is non-monetary, raw unknown stays unsupported, legacy cache preserved.
No native/maturity promotion; effects/images/explicitDustSpam policy follow.

S13 effects-backed claimable quantities candidate follows merged #163 failed and
technical visibility. `behavior-specs/s13-claimable-effects-history.md` owns bounded
verified effects, exact proof/cache upgrade and no issuer-income inference. No
schema, security authority or native acceptance/maturity promotion.

### S13 Activity Slice 6c candidate (2026-11-04)

Explicitly user-reversible, presentation-only issued-asset hiding;
remote branded images deferred pending native bounded streaming and
transport-level redirect prohibition; local identity avatars remain.
[Contract](behavior-specs/s13-activity-images-visibility.md).
No new ledger authority, auto-spam classification or native acceptance;
S13 remains L3 partial. CI/Review must use exact remote PR HEAD.

### S06 / LC5 phase 1 curated asset cache candidate — 2026-11-05

Clean-room **Adapt** of Stellar's per-source durable directory behavior using
existing Fresnica S06 asset identity, platform HTTP port, Realm cache pattern
and AppServices lifetime. Scope: approved Mainnet source IDs, isolated public
12-hour snapshots, stale-while-revalidate, failure cooling/manual Retry and
no untrusted empty-list poisoning; no ledger or authorization authority.
[Contract](behavior-specs/s06-curated-source-cache.md).
PR remains subject to exact-HEAD independent review, CI and deferred native
acceptance. No S06 maturity promotion. Phase 2 metadata/icon and Phase 3 other
LC5 consumers are explicitly not included in this PR.

### S06/LC5 Phase 2 — token metadata, opt-in native icon cache candidate (2026-11-05)

**Adapt** (clean-room implementation) from Stellar token icon behavior.
Owner S06 shared asset metadata with Home, Add/Manage Asset, Send and S13
Activity display consumers. [Behavior and security contract](behavior-specs/s06-token-metadata-icons.md).
Use exact network, code and issuer partitions; metadata 7-day TTL,
24-hour negative cooling, verified issuer home_domain/TOML; sanitized
curated/issuer icon candidate order. Native transport must limit image
bytes during reading, refuse redirects before next request and bound
dimensions; React Native remote URL fetch is not used. UI default-off,
Mainnet-only, session-scoped consent with fallback to local identity.
No sensitive data or image bytes in Realm/History/Signer stores.
Phase 2 PR remains **pending latest-head Work Review/CI/native acceptance**
and user-controlled merge; no maturity promotion. Phase 3 LC5 products
(dApp details/icons, Claimable current-state, Resolver) remain deferred.

### LC5 Phase 3 / S14 public dApp detail and logo cache — candidate (2026-11-05)

Trace: S14 public directory display, LC5 consumer closure. **Adapt**
from Stellar's 24h dApp details and 7-day icon winner/24h failure policy,
clean-room product behavior; do not copy donor source/artwork. Base merged
`main@b68ab23f2ce00b6282cf97b2ec832bcbe6017c78`.
Public Realm v12 dApp details (network+app ID), strict remote source
validation, stale/30sec retry, no wallet consent or authentication authority;
default-off native bounded image transport reused from S06 phase 2.
[Contract](behavior-specs/lc5-dapp-details-icons-cache.md).
S11 live Claimable snapshot and S22 remote identity Resolver remain
**deferred** because their live source/consumer/authorization is not
established. Existing typed-memo-aware local contacts are **reused**,
not reimplemented. PR CI/Work exact-HEAD review and native product-flow
remain pending, no product maturity promotion.

### 2026-11-06 `main` 当前交付覆盖及验收边界

**事实基线：** `main@b944cf34e2d9552acc8df79fa9304fb94d6a14df`
（PR #172 merge commit）。下表更新「代码已合并」而不篡改
历史候选结论或擅自重新评定整个产品 ID 的成熟度。

| 追踪范围 | 当前合并事实 | 未验收或产品前置 |
| --- | --- | --- |
| S06 / LC5-1 | #170 最终 HEAD `d946c65c6f47644c1e793577b08075550145ed36`；Realm v10 三源缓存，12h TTL、离线和无效响应防覆盖 | 资产风险/完整发现与原生 UI，未升级 S06 L4 |
| S06 / LC5-2 | #171 最终 HEAD `472c394af515b874342bea47b51593d8f3174e9e`；Realm v11 exact network/code/issuer，7d 成功 TTL、24h issuer 失败重试，默认关闭的经 native 公网 IP/TLS 校验图标 | iOS/Android 真机恶意网络响应、重定向、取消与无障碍 |
| S14 / LC5-3 | #172 最终 HEAD `06e3bf8118cdd3a1ec8240a5c9676ab59e7698e3`；Realm v12 exact network+app ID，24h 只读详情/30s 重试与可选图标，修复并发旧快照覆盖 | 不能授予权限、自动连接或签名，原生产品流未签收 |
| S13 | #164 operation effects 可信金额与 #166 手动 issued asset hide/show 已合并；共享 S06 opt-in 图标 | 离线 Retry→重读→重启、账户网络切换、动态字体和读屏 |
| S07 / S22 | #159 G 地址 Memo Return、#162 Contacts/Activity/Send 联动已合并 | M 地址暂停；远端 Resolver 无获批 API、TTL/地址隐私契约；真机扫码/付款延期 |
| S23/S24/S26 | #129 网络/Settings 入口、#165 Terms 只读框架已合并 | 网络节点双端场景；法律正文、来源权限、版本/接受政策待 owner |
| S10 与 S15–S21 | Swap 生产报价/审阅/提交/恢复已有模块，dApp 目录/浏览器/权限/协议已有部分实现 | Swap 聚合、dApp Android 浏览器与 Freighter 敏感链尚未整体原生验收；旧开放 #127/#133 需重新核对 |

**S11 当前 Claimable 快照：延期。** 当前 S13 claim/clawback
Operation History 不能证明当前账户可领取状态，也不能代替
实时 Claimable 列表、claim eligibility 或授权能力。
**S22 远程 Resolver：延期。** 本地 typed Memo 联系人身份及 Realm
修订失效已存在；远程来源未经批准，不能擅自请求/缓存私有地址身份。

**实际下一步：** 文档事实校准 → S10 Swap 真实缺口 →
S15–S21 dApp 安全产品闭环 → Stage 8 剩余产品 → Stage 9 原生/真机验收与
正式发布身份。每个窄范围步骤单独 PR，当前远端 exact-HEAD Work Review
清零 P1/P2 后由用户决定 Merge；不自动合并。Automation V2.2/#78
暂停，iOS 真机 System Auth 取消→重试仍延期到 Stage 9。

### S06 / LC5-2 shared token icon parity — 2026-11-06 candidate

One-PR clean-room Adapt from Stellar TokenIcon/TokenAvatar/Registry behavior:
Mainnet and Testnet media with explicit consent, Mainnet cached approved
curated refresh after opt-in, Testnet verified issuer TOML-only (no Mainnet
catalog crossover), issuer organization logo, persistent public metadata
partitioned by exact network/code/issuer, same Home/Add Asset/Activity
control, clean-room native XLM vector, and image decode failure fallback.
Existing secure native media transport and all wallet signing/Capability
boundaries unchanged. Automated and Realm validation cannot substitute
for Android/iOS native product-flow and Stage 9 deferred acceptance.

### S10 2026-11-06 quote expiration and default-slippage slice

**Status: candidate, pending exact-HEAD Work Review and merge**, based on
`main@49aec7fa0846399f5fa1056422cbdba3c497fae6`. Source of behavioral
parity: Stellar Exchange's 0.5% default and visible quote freshness; decision
**Adapt**, clean-room, Fresnica production owner `features/swap` with existing
`capabilities/path-payment` as transaction authority. The UI now disables
an expired selected quote in place and refuses stale queued Review callbacks
before calling any ledger/build port. On-screen expiry refresh is local and
cancellable; underlying C1 quote/XDR monotonic expiry and D1 signing remain
unchanged. Default slippage is 50 bps, preserving user-selectable presets and
custom policy. This scope excludes Token Icon (parallel PR #174), native
acceptance and permission/Signer modifications.

Validation: in-scope regression for a quote expired on arrival, expiry while
open, stale callback and route timer replacement. Existing Swap Max, stale
quote, explicit authorization, result and recovery tests remain part of the
full Jest guard. **No S10 L4 promotion**: live Testnet broadcast, simulator
and real-device product flow, native accessibility and iOS System Auth
cancel/retry remain in Stage 9.


### 2026-11-06 S15 trusted directory browser launch — product candidate

**Base** `main@46b222f72a9535a498e79875e5c265f5aca7af60`
(after #175), pending exact-HEAD independent Work Review and user merge.
Source behavior: Stellar catalog-to-browser launch; owner S15/S17/S18 with
`app/navigation` composition. **Adapt**, clean-room. This one product
slice makes the existing read-only S14 FChain directory's detail sheet
actionable. The sheet displays the **actual directory launch URL at Open**
rather than a possibly 24-hour-old detail-cache website URL. Missing,
stale, mismatching or unavailable detail records cannot authorize implicit
connection; a mismatch shows a warning. Ordinary browser navigation
remains available with the existing explicit S17 permission prompt.

**P2 resolution after Work reviewed 412704d:** A recent validated FChain
API listing is public data, **not** proof of editorial review. The
live-evidence predicate now additionally requires an explicitly approved
network/app ID/URL tuple. The reviewed tuple list is **empty by default**
and not supplied or exposed by production App composition. Implicit
read-only Freighter connection is therefore **OFF** for all real entries
until the operator's editorial policy and exact entries are independently
approved in a separate, reviewed product change. A future reviewed tuple
could qualify only for a live verified row, an aligned details URL and
a one-use 30-second App-memory proof for the first browser document.
Five-minute live API attestations never survive offline cache fallback,
failed revalidation or Realm reopen. No durable grant or transaction
signature/submit authority is minted.

Validation: targeted catalog, launch, navigation, S14 screen/detail and
Freighter browser tests, including redirect/origin, stale/cancel and
revoke; no new Realm schema/native network code. Existing S16 Android
native proxy prevents WebView network unsafe requests only when its
guard is available. **L4 remains pending** actual iOS/Android dApp
product flows, provider review, real Freighter integration and Stage 9
auth cancellation/retry. Historical PR #133 is not merged or replayed;
its assumptions and test ideas were independently re-evaluated against
the current main. #127 remains a separate old open PR, not a merge gate
or authorization source for this product slice. Token Icon #174 is a
parallel independent workstream and unaffected.

### S11 current claimant balances, risk groups and reviewable claim (2026-11-09)

Candidate only, pending PR creation, exact-HEAD Work review and user merge. Based on `main@62be0683f18c40975c5fc1dea7cd5240833791de`. Owner: `capabilities/claimable` with `features/claimable` and current Horizon/Realm v13 adapters; decision **Adapt** self-developed Stellar behavior with user-provided ownership confirmation, **not** direct copy. Concrete migration differences: [S11 source-to-target register](s11-stellar-migration-differences.md); contract: [S11 behavior spec](behavior-specs/s11-claimable-product.md). S11 live balances are distinct from S13 claim/clawback historical effects. UI reads only current-account/network snapshots; a fresh, exact same-network by-ID Claimant/predicate check gates reviewed unsigned XDR and the established SDK/Core signer/recovery pipeline. User display spam overrides have no signature authority. Native product-flow acceptance is deferred to Stage 9, not assumed passed by Jest or CI. **Do not promote to L4 before real device evidence**.


### S11 Stellar-aligned Home Claimable UI follow-up (2026-11-09)

Based on `main@f898e8f04e9096dfdd553d00400e5dbc73f20978` after merged #178. Owner:
`features/home` asset category chooser + `features/claimable`
embedded list/details and existing `AppModal`, `TokenAssetIcon`, `SlideToConfirm`.
**Adapt**, not copy source bytes, from the self-developed Stellar
`AssetsList` / `TokensList` / `ClaimableItem` / `ClaimableDetailsOverlay` /
`ReviewTransaction` UI; user authorized self-developed source reuse, no
new direct-file copy/exception. [Before/after and retained differences](s11-claimable-ui-parity-delta.md).
Home remains focused while switching Assets ⇄ Claimable, with a
**non-revivable category epoch** bound to the existing Claim signer
authorization/current-account/network gate. New public snapshot
`everSeen` history is partitioned by network/account; LP remains
unavailable and no unknown token metadata is invented. Exact-XDR
authorization, pre-pending cancellation boundary and original uncertain
recovery are unchanged. Native emulator, real-device and Stage 9 iOS
System Auth cancel→retry acceptance remain deferred; this is not an L4 claim.

### S06 unknown-Token presentation follow-up — 2026-11-06 candidate

Stellar TokenIcon/TokenAvatar use an unknown-asset fallback after image
candidates fail. Fresnica uses the user-approved specific default-Token image family
(resized locally) with a file-level provenance approval record. The shared
TokenAssetIcon uses the same unknown-Token display on Mainnet and Testnet;
XLM and all S22 account/contact address avatars remain separate. No
public-HTTPS transport, Realm, account or transaction behavior changes.
Native visual acceptance and Work exact-HEAD review are still required.
See S22 spec for deferred remote address-avatar privacy/provider decision.

### S05 Home XLM fixed/native balance details — 2026-11-06 follow-up candidate on PR #177

Clean-room Adapt of observed Stellar user flow: fixed native XLM above
independently scrollable issued Tokens, reliable available/reserved balance,
expandable read-only XLM details with net sponsor offsets, sell liabilities
and exact current-network trustline identities. Reuse existing AppModal sheet
with swipe-to-dismiss. Display authority is a network-account-scoped, fresh
read-only projection of Stellar state and ledger parameters; stale/mismatch
must fail closed. No XRPL account-object reuse, staking claims, wallet
transaction preflight changes, or new persisted balance cache fields.
See the S05 Home balance-details behavior specification for tests and
deferred native device acceptance.

### PR #177 S06 visual follow-up — 2026-11-09

**Adapt / local visual assets:** fixed ImageUnknownTrustLineLight Token
fallback across both networks and all asset surfaces, shared credit detail
icon, original native XLM square mark, Fresnica/Firefly rocket brand mark
and iOS/Android App Icon density sets. Exact user ownership permission,
source hashes and reproduction boundaries are recorded in the November 9
provenance record. Source logos with FIREFLY wordmarks are deliberately not
shown as Fresnica. No business Capability, network partition, external
media consent, Signer, transaction or recovery changes. Device visual
acceptance remains pending even with image/resource tests.

### S13 Activity controls completion candidate — 2026-11-09

Based on main118460b (includes merged #164/#166 and current shared S06 icons).
[Current behavior contract](behavior-specs/s13-activity-controls-completion.md):
compact header filter entry; draft Cancel/Apply; direction/type/exactasset/actual
quantity filters, independent failed inclusion, unified reversible technical/
small native payment visibility; Today/Yesterday by device local calendar; shared
asset-pair icons. Public Token image privacy moves to Settings -> Privacy under the later S06 policy. No new spam
authority or History schema/write pipeline. S13 remains L3 partial pending actual
dual-platform native, offline Retry/restart, dynamic-font and screen-reader evidence.

### 2026-11-09 S06 public Token logo recovery candidate

**Adapt / narrow repair:** after merged #177, preserve the correct
owner-approved image_unknown_trustline_light fallback and local XLM
artwork while recovering real public Token imagery where verified.
Explicitly classify the approved Soroswap catalog's valid contract-only
(no classic issuer) rows as unsupported rather than treating them as
malformed *credit* assets; retain strict fail-closed behavior for corrupt
credit/issuer rows and last-good source cache. Observe shared icon cache
updates in mounted TokenAssetIcon without cancelling/restarting requests
on unrelated revisions. Default-OFF public media consent, Mainnet/Testnet
partitioning, security transport, app branding, Signer/authorization,
exact-XDR and transaction/recovery pathways are unchanged. JS tests and
repository integration checks are not Android/iOS product-flow acceptance.

### S06 public Token imagery default-ON with persistent privacy choice — 2026-11-10 candidate (PR #180)

Owner-approved product correction to the formerly opt-in-only public
Token artwork: when an active Token icon view needs a real Logo, the
safe native asset pipeline is automatically eligible on Mainnet and
Testnet. The single Settings -> Privacy preference is ON by default
and stored wallet-wide (across networks) in the existing validated
NetworkPreferences JSON. OFF persists across restarts, aborts in-flight
reads, discards memory image cache and shows the approved local
unknown-token graphic. Persist before applying the in-memory switch;
on storage failure, do not falsely claim the preference changed.
Disclosure explains external provider IP/time/image URL and possible
issuer visibility. No selected wallet/contact address, signer or
sensitive material is attached to image requests. No authority for S22 remote account avatars is
conferred. UI removes Home, Activity and Add Asset ad-hoc controls.
Existing source-identity validation, insecure response rejection,
bounded native transport, read-only candidate behavior, Mainnet/Testnet
isolation, and signed transaction/recovery semantics remain unchanged.
Device-level privacy/network/visual acceptance remains deferred.

### PR #180 2026-11-10 S06 Work P2: offline curated-logo recovery

**Targeted fix / Adapt:** Once all three allowed Mainnet curated source
requests settle, TokenIconPort releases the shared in-flight Promise
rather than keeping the first offline failure for the entire AppServices
session. New mounted consumers retry through the existing
CachedAssetCatalog cache/30-second cooldown (no polling, no forced
refresh or bypass). Verified offline first mount, immediate re-mount
without new HTTP reads, online recovery after cooldown, restored logo,
and valid catalog re-use in a single session. Preserves opt-out,
Testnet isolation, existing source/cache fail-closed behavior, secure
native download, and local fallback. Native visual/offline recovery
acceptance is deferred pending device execution.

### S13 dust-control follow-up and avatar audit — 2026-11-10

Based on main72f7648. [Independent dust control](behavior-specs/s13-dust-filter-avatar-audit.md)
separates the existing <=0.1XLM receipt display rule into its own Cancel/Apply
switch and removable active chip; no history/cursor/cache or risk authority changes.
[Fresh avatar audit](behavior-specs/s13-avatar-reference-audit-2026-11-10.md) explicitly
records account remote-address images versus Fresnica local patterns, pair layouts,
contract/document and unknown-reference differences. Avatar implementation is not
changed by this investigation, and no new address-avatar provider is authorized.
S13 stays L3 partial; native acceptance remains independently open.

### S05/S06 Home Token list and shared address presentation — 2026-11-10 candidate

Clean-room **Adapt** from the pinned Stellar Token list visual roles: compact
category-to-XLM spacing, avatar/identity and amount icon alignment, available
XLM with a separate reserve row, and silent same-partition reserve refresh.
All existing address abbreviation helpers now delegate to the shared
`first4...last4` formatter (S02/S09/S11/S13/S22 consumers). Exact identities,
copy/share/QR, Balance Capability and transaction policy are unchanged.
Behavior/provenance and acceptance boundaries:
`behavior-specs/home-token-list-presentation.md`. No maturity promotion or
new native acceptance is claimed; independent exact-HEAD review precedes merge.

### S13 account-avatar alignment candidate — 2026-11-10

Follow-up to merged #182; [avatar behavior contract](behavior-specs/s13-avatar-alignment.md)
supersedes the audit-only implementation deferral for Activity. Adapt/clean-room,
Stage4/S13 still L3 partial: account subjects use rounded-square images with generic
person fallback, ordered diagonal asset pairs, contract/document glyphs and small
caption asset icons. Activity bypasses local identity patterns; other S22 consumers
keep existing visuals. New account-address media is independent of default-ON S06
Token imagery: Settings -> Privacy default OFF, persist before applying, disclose
full public addresses to horizon.stellarcn.org plus IP/time. Existing bounded native
transport, memory-only image cache, lifecycle cancellation and late-result fencing;
no names/Memo/signing data, persistent image cache, Realm schema or transaction change.
No live provider or native visual/accessibility acceptance is claimed. Exact-HEAD
independent review and CI pending; no maturity promotion.

### S13 Activity parity correction candidate — 2026-11-10

One user-requested follow-up to #184 at main677325b0. Contract:
[Activity correction](behavior-specs/s13-activity-parity-correction.md).
Adapt/clean-room, same Stage4/S13 L3 partial. Routine polling/node checks are silent,
background reads keep button appearance and loaded pages; explicit refresh/errors
retain feedback. Default-ON address images preserve explicitOFF, separate from
Token settings. Avatar-only native256KiB budget accepts the independently probed
256px/89963-byte test PNG; Token remains64KiB and all native safety checks stay.
History list/detail both join transactions and bind validated typedMemo to exact
transaction hash and recipient; failed DTO discards unproven Memo. Pair/contract/
maintenance/failed-intent titles align with subject roles; cached contract labels
remain display-only and contract-only tokens never become classic trustline assets.
Remote15-item windows bridge cache head with bounded120-page reads and resumable
background expansion toward500; live cursors, exact-ID dedup, numeric token order,
partition retirement, retry and accessible load-more/gesture guards retained.
Source raw layouts, native pixel equivalence and device acceptance are not inferred
from passing helper/CI tests. Current exact-HEAD review/CI pending.

### S04 session/privacy candidate — 2026-11-11

User-authorized strong App Passphrase policy; routine signing still prefers System Auth, important maintenance retains fresh-passphrase authority. Candidate implementation adds cold-start/manual/30-second-background access locking, SDK result-generation retirement, sensitive navigation remount and native privacy shielding; see `behavior-specs/s04-session-privacy.md`. Generic biometric app unlock remains upstream-blocked. This is unmerged implementation evidence, not native acceptance or maturity promotion. Stage 9 real-iPhone cancellation/retry remains deferred.

### S05/S06 Home asset-row visual alignment — 2026-11-11 candidate

Home-only layout now uses compact rounded avatars, smaller amount-prefix icons,
cached domain/issuer subtitles, exact-string monetary formatting and a prominent
XLM row with a grouped lock/reserve line. Accessibility text scaling reflows the
identity/amount into separate lines. Domain reads reuse the network-scoped
public metadata path without new requests; privacy/cancellation remain enforced.
No transaction, persistence, fiat or asset-ordering authority changes. Existing
Home strict architecture scope applies. Behavior: `behavior-specs/home-token-list-presentation.md`;
validation/boundaries: `test/home-token-row-alignment.md`. Clean-room Adapt with
already owner-approved XLM artwork; no S05/S06 maturity promotion. Independent
Work exact-HEAD review remains required before merge.

### 2026-11-11 S04 authentication policy correction (candidate)

Owner defines all wallet-key operations, including ordinary signatures, as important. [Current policy](behavior-specs/s04-authentication-policy.md): biometrics for App access only, fresh App Passphrase for every transaction/message signature and key operation. Replaces the historical routine-signing System Auth preference and App-unlock upstream blocker. SDK/Core cryptography is unchanged; independent native OS authentication returns only an App-access result. S04/S07/S10/S11/S18/S19/S30 native product acceptance and exact-HEAD independent review remain separate; no L4 claim.


### 2026-11-11 S04/S24 confirmed network switch access correction (candidate)

Phase 0 passed; clean-room Adapt of existing Home/Settings network confirmation
and App-session ownership. Confirmed selection retains foreground browsing access
once across immutable network-service rebuilding for the same signer inventory.
Background during rebuilding, timeout or changed inventory fails closed; native
privacy background acknowledgements retain their cumulative count. Cold launch
and manual/background locks remain. No credential/signing/export authority is
carried; old SDK/services/results retire, and endpoint, network/account isolation,
busy/backup/unresolved-submission guards remain. Current behavior:
[authentication policy](behavior-specs/s04-authentication-policy.md).
Automated lifecycle/composition/App-owner tests are separate from native
network-switch acceptance and exact-HEAD Work review; no maturity promotion.


### 2026-11-12 S04/S24/S01 excess authentication correction (candidate)

Owner-approved narrow extension of #193; Phase 0 passed, clean-room Adapt of
existing Advanced confirmation and HD additional-account roles. Enabling
Developer Mode now requires one warning/confirmation only, with no wallet SDK
authorization port, credential input or protected-signer requirement. It neither
switches the network nor unlocks the App. Existing foreground/single-flight,
persistence, endpoint identity, network isolation and pending-recovery guards
remain. HD derivation retains fresh App Passphrase and exact source/index
authentication inside SDK/Core; removes redundant pre-verification of all local
signers. Failed SDK authentication has no product writes. Creation/import's
existing protection policy remains. Onboarding copy now states biometric App
access and passphrase-only key/signature operations. Current specs:
[authentication](behavior-specs/s04-authentication-policy.md),
[HD](behavior-specs/s01-hd-additional-account.md).
Automated evidence is separate from native acceptance and exact-HEAD Work
review; no maturity promotion.


### 2026-11-12 S04 Android cancellation P2 correction (candidate)

Independent #193 review of a95e713b0446c9ccaee714f67ce48316f3ddb039 reported
NEEDS_FIX / one P2: cancelled native sessions released their busy fence before
AndroidX terminal delivery, allowing the next BiometricPrompt to replace the
Activity's shared callback. The narrow fix separates JS cancellation from native
completion: settle the cancelled Promise false, retain native ownership until
terminal callback, and reject early retries before creating a new prompt.
Stale-ID cancellation and late-cancelled-success fail closed. App access remains
separate from passphrase-only signing/export authority; no iOS or SDK crypto
changes. Phase 0 passed; clean-room Adapt under existing S04 lifecycle ownership.

Regression carrier uses production module + actual AndroidX 1.1.0 with delayed
client execution, an empty debug-only host and a separate application ID. Native
mechanism evidence is distinct from real-device biometric/product acceptance.
See [current policy](behavior-specs/s04-authentication-policy.md). Old NEEDS_FIX
review is historical evidence; the new exact HEAD requires independent review.


Developer verification: the AndroidX regression failed on the old implementation
with `retry-admitted-before-old-native-terminal`, then passed with the corrected
native busy fence on Android emulator-5554. Actual AndroidX callbacks were queued
by the injected executor; the biometric client was not replaced by a JS Promise
mock. Success/cancel authentication is limited here to terminal-error/cancellation
mechanics, not physical sensor success. Debug/test APK assembly and
`:app:testDebugUnitTest` passed. `npm run check` passed 268 suites / 2493 tests,
types/lint/architecture/provenance (998 files, zero unapproved donor collisions),
artwork and locale gates. Local Gradle initially reused stale source snapshots;
the final native regression disables file-system watching and recompiled the
changed module/test before passing. No release repackaging or iOS rebuild was
needed for this Android-only correction.


### 2026-11-12 S13/S22 shared account-avatar consistency (candidate)

Owner promotes existing Activity address-avatar behavior to all current user
avatar surfaces: operation participants, contacts/picker cards, Swap account card,
Account Detail and Wallet Ready. Phase 0 passed; clean-room Adapt reuses Fresnica's
existing display-only AccountAvatarPort and privacy consent. App owns one current
service provider across routes; contacts owns the shared loader; ui owns image /
generic person presentation. All card variants honor supplied avatars, and names
or memos never choose imagery. Generic fallback replaces the inconsistent local
identicons/initials at those consumers. Sizes may vary by layout, with shared
rounded-square/cover and generic-person rules.

Cache is the single image authority across surfaces/service generations. Decode
failure propagates fallback without an infinite retry loop; old URI failure cannot
remove a new image. Existing default-off disclosed avatar opt-in, bounded HTTPS
transport/cache, lifecycle/cancel and network retirement remain. Token imagery,
identity/name/address/memo authority, transactions and wallet schema are unchanged.
Current behavior: [avatar alignment](behavior-specs/s13-avatar-alignment.md).
Native visual / real provider / accessibility acceptance and independent exact-
HEAD review remain separate; no maturity promotion or real address requests.


Developer verification: `npm run check` passed 270 suites / 2511 tests,
TypeScript, lint (warnings only), aliases/architecture, provenance (1004 files,
zero unapproved donor collisions), artwork and all locale dictionaries. Coverage
includes all card-avatar slots, shared image/fallback frame/accessibility, inactive
participant propagation, old account/service/decode results, shared load/reject
notifications and independent concurrent address reads. Navigation composition
tests were adapted to the provider moving from Activity to the App root.
Production Android and iOS JS bundles and assets compiled successfully. Local
Watchman recrawl / React Native export warnings were supplementary build warnings,
not a reason to change unrelated tooling. No native screenshot, real-provider
request, physical-device visual or screen-reader acceptance was performed.


### 2026-11-12 S13/S22 mounted avatar expiry P2 correction (candidate)

Independent #194 review of 4994648892c2494c84873a45cb076ea69bcfc337 reported
NEEDS_FIX / one P2: cache expiry/eviction changed the rendered URI without
changing any load-effect dependency. Reuse the existing Token icon hit-to-miss
pattern in shared AccountAvatar: observe URI, load only if missing, and keep
foreground/consent/identity/policy and shared decode-rejection guards. Ordinary
renders after failure do not create a retry loop. No polling, cache/transport
policy changes, native code, transaction authority or image-provider changes.

New regressions retain the same mounted hook instance and advance the actual
AccountAvatarPort clock across its 600000ms TTL. Cover successful refresh,
failure with bounded request count, decode rejection without looping, and
64-entry eviction without a policy revision change. All three new cases fail
against the reviewed implementation. Phase 0 passed, S13/S22 clean-room Adapt;
native/provider/visual acceptance and new exact-HEAD Work review stay separate.

Developer verification: all three new mounted TTL/eviction tests failed before
the fix and passed afterward. Focused avatar tests: 2 suites / 18 tests passed.
Full npm run check: 270 suites / 2514 tests plus TypeScript, lint (warnings only),
architecture/provenance, artwork and locale gates passed. Separate full Jest run
with Watchman disabled also passed. No new native package, provider request or
visual/screen-reader acceptance is claimed for this effect-only correction.

### 2026-11-12 S13/S22 mounted avatar capacity P2 correction (candidate)

Independent #194 incremental review of
d7bb95c185d7af2f5e5c4f8d2f656009bae3e295 confirmed the TTL fix, but returned
NEEDS_FIX / one P2: 65 subscribed mounted identities can repeatedly evict and
reload each other in the 64-entry shared cache. This correction supersedes the
previous eviction-reload behavior while retaining automatic TTL refresh.

Shared AccountAvatar now remembers the identity/service/policy of an observed
image. Its URI hit-to-miss recovery asks the port to refresh only a retained
expired entry; an absent capacity-evicted entry stays fallback until a new mount,
activation, identity/service or lifecycle/policy change. Initial mount-effect
replay still retries an aborted initial load. Capacity, transport, privacy,
concurrency and rejection guards remain unchanged. No timers or visible-row
special cases. Phase 0 passed; S13/S22 clean-room Adapt, no maturity promotion.

Repository regression harness keeps 65 separate mounted hook instances, real
shared-port subscriptions, effect dependencies/cleanup and successful download
notifications. On the reviewed source it made 351 requests in the bounded run
instead of 65. After correction it stabilizes at 65, ordinary re-renders keep
images unchanged, and explicit reactivation adds exactly one request without
starting another eviction loop. This is automated/helper evidence, not native
React Native visual or physical-device acceptance. Existing TTL success/failure
and decode-rejection cases remain covered, plus direct port miss/expiry policy
and mount-effect replay. Focused verification passed: 3 suites / 21 tests.
New exact-HEAD independent Work review remains required; PR is not merged.

Developer verification: full npm run check with Watchman disabled passed
271 suites / 2517 tests, TypeScript, lint (warnings only), formatting,
aliases/architecture, provenance (1005 files, zero unapproved donor collisions),
artwork, locale and bridge checks. Final TypeScript rerun passed after the
mount-replay regression was added. Native/device/provider acceptance was not run.

## S07 / S10 shared asset selection — 2026-11-16

Behavior/acceptance scope: [Send / Swap asset selection](behavior-specs/send-swap-asset-selection.md). Clean-room adaptation of the asset-selection role. Shared feature-owned bottom sheet, code/issuer search, icons and balances; Send positive-balance candidates and amount reset; Swap opposite-side exchange and draft/quote reset. No maturity promotion or native acceptance claim. Existing transaction/SDK boundaries retained.


### S04 / S07 / S10 password policy and authentication overlay — 2026-11-17 candidate

Adapt, clean-room from Stellar password-overlay behavior; no donor code. Existing
accounts/onboarding/security owners follow upstream
15-character recommendation and explicit short-password risk acceptance, adding
Mobile-only numeric/weak-password screening. No upstream repository change. Existing
credential verification stays compatible. Send/Swap keep exact reviewed transaction
identity while using shared PassphrasePrompt after the slide; no duplicate summary
or advance password notice. Feature UI + presentation primitive + existing common
submission guard only; SDK/Core, schema, native media/biometrics and cryptographic
formats unchanged. See s04-authentication-policy.md for lifecycle/cancel/expiry.
Automated evidence is not Android/iOS product acceptance; native acceptance pending.

### S05/S06 native asset-details sheet — 2026-11-18 candidate

Adapt, clean-room implementation informed by Stellar ActionPanel/ExplainBalance
interaction roles at donor `bd0f4540b2496a57314e4e29bc6fcf8ff691b60f`.
Home asset details use the already installed React Navigation native-stack
formSheet on iOS and Android; platform drag/scroll coordination replaces the
asset-only custom gesture layer. Feature owner remains Home, with navigation
in app composition. Public account/network/asset identity and existing Balance,
watch-only, stale-data and transaction boundaries remain authoritative.
No donor code, new dependency or maturity promotion. Behavior and verification
boundaries: [asset sheets](behavior-specs/s06-asset-sheets.md).

### S19 SEP-53 native reply repair — 2026-11-23 / PR #230 candidate

Clean-room Adapt repair of the Android Fabric SEP-53 reply dispatch and iOS
native callback lifetime. Fabric replies consume the original document-bound,
one-use native handle; missing, malformed, consumed or retired handles fail
closed without a window/document fallback. iOS exposes its existing 120-second
callback deadline through Fabric Codegen, bounds review/retry/SDK completion to
that deadline, and returns a correlated failure in the original document.

Verified implementation HEAD: `615bbd3ce1120c2b31c618020deb3b5bc86e7d3a`.
The final documentation update records this implementation without changing
runtime code. Full evidence and remaining cases:
[SEP-53 native reply repair report](test/sep53-native-reply-fix-2026-11-23.md).

- Automated npm validation: **306 suites / 2,910 tests passed**.
- Android emulator native transport: **22 passed / 0 failed**, using the actual
  Fabric manager. All five new regression cases fail against the original APK.
  Synthetic transport responses provide no wallet-signing acceptance claim.
- iOS Simulator runtime helper: the actual **120-second** native callback expiry,
  Fabric deadline metadata, direct WK Promise rejection and production Freighter
  failure response were observed in the original document.
- Android emulator normal product UI: cancellation returned a correlated error
  without a signature; empty passphrase disabled Sign; wrong passphrase retained
  review and cleared input, followed by a successful correct retry. All three
  D04 byte cases passed real native review, fresh App Passphrase and SDK signing.
  The **13-byte UTF-8
  Unicode challenge** verifies; trimmed bytes fail verification. The official
  playground button's raw `YQ==` verifies as **4 literal bytes**; decoded `a`
  fails verification. An explicit `blobEncoding: "base64"` protocol fixture
  drives the same real product signing pipeline: decoded `a` verifies as
  **1 byte**; literal `YQ==` fails verification. This last case uses a protocol
  fixture, not the official button or a synthetic signature. All three responses
  match the original request ID and current public account; each **64-byte
  signature** passes independent `@stellar/stellar-sdk` verification.

D04 evidence is indexed in the linked report:
`android-d04-unicode-success-verified.json`,
`android-d04-literal-verified.json`, and `android-d04-base64-verified.json`.
D06 pending same-origin reload also passed: a real new document closed the old
review and secure input, observed no old-ID reply, and accepted a new request
whose cancellation returned the matching new ID. The remaining D05/D06 branches,
including the SDK-in-flight invalidation matrix, remain outside this passing claim.
iOS product/real-device acceptance and Stage 9 real-device System Auth
cancel/retry remain deferred. No S19/L4 maturity promotion. Per the owner's
instruction, PR #230 remains a candidate for consolidated user review; it is
not merged and no independent Work approval is claimed.

### S19 iOS native-expiry timing follow-up — 2026-11-24 / PR #230 candidate

The independent Work review at `16540b7021d57dea7c601e49421f4405eefa7efa`
concluded APPROVED with no P1/P2 and one P3: a wall-clock rollback between
native handle creation and JS timer setup could leave the review open after
the native callback expired. Implementation
`bcc8cb0933378817f2bc49543afd23c5f506f032` closes that gap with a typed
expiry event from the existing monotonic native timeout, matched to the
current verified origin and one-use handle. Consumed handles emit no event;
old or mismatched events cannot expire another request. The existing
generation, session and secure-input cleanup paths handle expiry, including
request/expiry delivery in the same React batch. No signing, authorization
or clock-domain conversion implementation is added.

The old implementation fails 8 of the new JS regression assertions.
Focused verification passed 3 suites / 63 tests; the complete repository
gate passed **306 suites / 2,922 tests**. Fabric Codegen and patch
idempotence passed on both the existing dependency and a fresh
integrity-verified WebView 14.0.1 package. These are automated/generated-code
checks. The iOS Simulator build also passed at the implementation above.
A controlled-clock runtime using production SecureDappWebView received one
active native expiry after 120,698 ms and the original webpage's matching
failure after 120,680 ms, while the helper's JS wall clock was five minutes
behind. An early-consumed control produced no expiry over 121,707 ms.
These are separate elapsed measurements within the RN and webpage realms.
The helper used the unchanged native 120-second timer and no JS lifetime
timer; host/device clocks were untouched. This is native transport evidence,
not wallet review/signing UI acceptance. Full evidence and limitations:
[SEP-53 repair report](test/sep53-native-reply-fix-2026-11-23.md#ios-p3-follow-up--2026-11-24--pr-230).

The prior Work approval remains historical evidence for its exact HEAD.
The new candidate requires the owner's consolidated review; no new Work
approval or merge is claimed. Unaffected Android native results retain
their original source/acceptance scope. iOS real-device wallet signing,
review/input-clearing product acceptance and Stage 9 System Auth
cancellation/retry remain unexecuted or deferred. No S19/L4 maturity promotion.

#### Current main integration and final verification

During finalization, main advanced through PR #231 to
`d84502472e1f0e4ca81942f52fd54647246bcb9d`. The repair branch integrated
that main in `b7103d834cd7bf028c057d74ea7394cb270d104b`; automatic merging
preserved both the review layout and all expiry/secure-input guards.
The exact integrated tree passed the complete repository gate:
**308 suites / 2,947 tests**. The previous 306 / 2,922 result remains
the pre-integration P3 run.

The actual iOS build/runtime HEAD remains `bcc8cb0`. Native directories,
patch/Codegen, dependencies, verified WebView/injection and secure-input
implementations are unchanged; their identities and full gate results are
recorded in `main-integration-validation.json`. Native runtime was not
repeated or relabelled as an execution of the integrated HEAD. The merged
handled-tap/keyboard-inset UI differs from the historical Android layout,
so its old tap sequence is not acceptance of the new layout. Existing
product/real-device limitations and the requirement for consolidated user
review of the final exact HEAD remain unchanged.


## S13 compact operation detail presentation — 2026-11-24 candidate

Base main `74a4a4fc38a8608ae91b5e56d281d6ac5f721178`, after merged #232.
Trace S13, Stage 4; Phase 0 passed, reuse 2a/2b/2c foundations; Adapt /
clean-room Activity detail presentation. See the [compact detail amendment](behavior-specs/s13-activity.md#compact-operation-details-owner-request-2026-11-24).
Existing strict Activity/Contacts/Accounts/UI/App scopes; History and local
identity capabilities remain the authority. No donor code, dependency, schema,
signature, transaction or recovery change. Native product-flow acceptance and
exact-HEAD independent Work review remain pending; no maturity promotion.

### S06 / LC5-2 bounded offline public token icons — 2026-11-24 candidate

Owner-approved maintenance from main `d156fa6d6581b45cef0c9184f7270b2809ce5a86`.
Decision **Adapt**, Fresnica clean-room implementation; see the dated policy in
[the S06 behavior specification](behavior-specs/s06-token-metadata-icons.md).
Known/successful image candidates render before issuer enrichment. Android/iOS
private binary caches add seven-day freshness, stale/offline reuse across
sessions, 20 MiB / 500-entry LRU bounds, integrity/decoding checks and native
lease revocation on privacy OFF. Account/network session close preserves
network/code/issuer-partitioned public bytes. Runtime recovery retries mounted
consumers with short transient cooldowns; invalid issuer data keeps existing
negative-cache policy. No image proxy, new domain allowlist, Realm image data,
donor source or new external dependency. TokenAssetIcon/context are now strict
presentation scopes. Repository tests and native cache fixtures/compile are
separate evidence; exact-HEAD Work Review and real native product acceptance
are not implied. No S06/LC5 maturity promotion or Stage 9 auth acceptance.

### 2026-11-26 S04/S13/S22 local address Identicon (candidate)

Owner-approved [avatar follow-up](behavior-specs/s13-avatar-alignment.md), Adapt;
DiceBear 9.4.3 MIT packages, CC0 1.0 Identicon design, no donor code. Local default,
per-account online selection under existing global consent, shared presentation.
No maturity promotion or native acceptance implied.

S14 / S16 / S17 discovery and browser controls: [behavior and acceptance specification](behavior-specs/s14-s17-dapp-discovery-and-connection-controls.md). No Stage 9 promotion.


### S11/S12 result and S14/S15 Actions consistency (Phase 2b, clean-room Adapt)

- **S11 Claimable**: passive refresh with retained rows stays quiet; an in-flight or stale balance cannot be claimed. Manual refresh retains feedback; an expired/failed snapshot remains visible as stale. The shared result screen checks the original hash against a terminal record matching the claim, account and network. Reconciliation is never resubmission.
- **S12 Markets**: Orders/LP results now use the same safe-area layout and status affordances as Send, Swap and Claimable. An uncertain result reuses Markets recovery and the original hash; no generic submission handler was introduced.
- **S14/S15 dApps**: Actions suggestions share the directory’s one-use live-list launch proof. Unverified/custom/Recent/QR paths retain the warning. The UI-only contract does not change authorization, signing or supported transaction kinds; see the [Actions behavior contract](behavior-specs/actions-stellar-alignment.md).
- Owners: features/claimable, features/markets, features/dapps, app/navigation; transaction/recovery and dApp capabilities retain business authority. Existing strict scopes apply. Exact-HEAD independent review, Android/iOS safe area, screen reader and browser-return device acceptance remain separate gates.

## 2026-12-04 S18 / S20 candidate: bounded conditional balances and detached Blend

Phase 2b clean-room Adapt. [Classic refund-window creation](behavior-specs/s20-dapp-classic-asset-and-signing.md#conditional-creation-recipient-window-with-sender-reclaim) and [separate Blend AddressV2 approval](behavior-specs/s20-dapp-soroban-transaction-signing.md#independent-blend-addressv2-authorization) add typed projections to the existing dApp review, signing domains and original-document replies. See the [remaining gaps](behavior-specs/remaining-provider-and-signing-gates.md#dapp-signing-gap-map-s18--s20). Offline tests are not dual-device or hosted-page acceptance.
