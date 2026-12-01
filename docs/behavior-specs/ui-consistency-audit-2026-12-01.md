# UI consistency implementation checklist — 2026-12-01

Base: `main@adb4b061ab054a0cf4d380a4884fe7f28436d066`, branch `fix/ui-consistency-2026-12-01`. Phase 0 passed; F3 theme shell remains partially accepted. This is a clean-room Adapt of current Fresnica presentation and existing product roles in the information architecture §7, §7.8 and §14. Feature owners remain accounts/S03, security/S04, send/S07, request/S09, dApps/S14–S21 and settings; existing Capability, network/session and platform boundaries remain authoritative. No donor source, dependency, SDK, Realm, native privacy or transaction pipeline change.

The referenced Stellar surfaces are secondary-page chrome, account and security settings, transaction results, Request and dApp browsing roles; F3/F4 are nicknames within the maturity table, not another queue. Settings and Account lifecycle remain S02/S03/S04, Send S07, Request S09, and dApps S14–S21 under the existing traceability ledger and stage/acceptance mapping. The UI changes extend only the existing strict presentation scopes; the existing Capability and App composition boundaries retain eligibility, passphrase verification, transaction identity and session retirement. This slice does not promote any product ID to L4.

| Item | Source status |
| --- | --- |
| UI-01/02 | Shared header uses equal fixed back/action slots and flexible centered title; Settings, Accounts, About, Network, Recovery and Change Passphrase use it. Onboarding/Add Account, Send entry/review, Swap, Manage Assets and Request/Ingress/Deep Link use the shared header, including title-only and disabled/cancel variants. Narrow/dynamic text device check pending. |
| UI-03–06 | Security has switches, gated screenshot warning, draft-only fresh passphrase field and Save button, and ordinary Change Passphrase row. Failure/retry and lifecycle cancellation retained. |
| UI-07–09/14 | Recovery entry only from Account Details when `recoverySigners` has an eligible attached signer; public account identity shown. Hide only while visible. Passphrase page uses common header and retains cancel/lock flow. |
| UI-10–11/22 | ListRow navigation chevron is opt-in and text wraps. Settings navigation rows marked; duplicate Advanced About removed and version retained. |
| UI-12/13/15 | Accounts reorder controls only in explicit mode; account list/details labels localized. Existing account lifecycle callbacks retained. |
| UI-16/17 | Send result uses TransactionResult, original hash copy and safe network explorer with captured session check. Submitted/rejected/uncertain evidence and recipient card retained. |
| UI-18/19 | Long raw Request URI omitted by default; canonical copy/share/QR remain in Request. Actions owns the explicit payment paste and general scanner entries; the same typed parser, account/network/focus and foreground guards apply. Clipboard is read only after explicit entry or retry. |
| UI-20/21 | Catalog keeps both pull-to-refresh and a compact, focusable refresh button in populated, empty and error states when online and active. Both use the same guarded refresh action. No Retry banner. Recent error and empty are exclusive. |
| UI-23 | Reachable Accounts, Home, Onboarding, Pending Backup, Send loading/errors and Send Review labels localized in all three existing dictionaries (`en`, `zh`, `zh-TW`). Issued-asset empty state localized. Unreachable legacy AssetDetailsScreen/WalletReadyScreen are outside this slice; protocol names remain unchanged. |

Source and Jest checks do not establish native layout, real-device privacy, TalkBack/VoiceOver, exact-HEAD independent Work review, or product acceptance. No maturity or release promotion is implied.

## Local verification

- TypeScript `npm run typecheck`: passed.
- Jest `--runInBand --watchman=false --silent`: 330 suites passed, 3,499 tests passed, 10 existing skips. Watchman was unavailable in this sandbox, so the successful run used Jest's non-Watchman crawler.
- Full repository ESLint: 0 errors, 92 warnings (including existing no-void/no-sequences warnings).
- `architecture:check`, `provenance:check`, `locale:check`, `alias:check`, and `git diff --check`: passed. Provenance scanned 1,225 files, no unapproved donor collisions; all three dictionaries have 1,551 keys.
- Native builds, narrow-screen visual layout, dynamic type, TalkBack/VoiceOver, real-device privacy, and product-flow acceptance: not run. Independent exact-HEAD Work review and remote CI: pending on the submitted PR.
