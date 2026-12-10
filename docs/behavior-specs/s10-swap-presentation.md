# S10 Swap presentation on current main

Decision: Adapt the existing Fresnica branch `stage6/add-assets-sheet-2026-10-23@7e708b4623388fdbcaef409d70eef2b5bab1984a`. Owner: `features/swap`, shared presentation in `ui/components`. Phase 0/Stage 0A and the existing light-theme foundation apply; Phase 2c remains partial. Existing S10 execution uses the Phase 6 shared transaction/recovery pipeline; this slice does not promote product/native maturity.

## This slice

- Reuse the branch's amount-input role, account identity card and transaction-result presentation with current main's existing form/quotes/review/result state machine.
- Accept a single decimal comma as a decimal separator. Never silently remove signs, letters or excess precision, combine decimal separators, or truncate a nonzero amount. Invalid, zero and out-of-int64 amounts remain visible and cannot request quotes. Capability validation remains authoritative.
- Account cards are display-only. The exact-review source/destination and full asset issuer rows remain visible; masking a header address does not replace exact transaction identity.
- Submitted is success; uncertain is unverified; rejected/authorization-blocked/unsupported-signer are failures. Always preserve original hash, result code, authorization and ledger when available. No result page offers a second submission.
- Keep current pending-history/reconciliation actions and history-read failures, including after an accepted broadcast. Copy and explorer actions operate only on public hashes through injected platform functions; failures allow retry and cannot change transaction status. Explorer links use the original network/hash. Obsolete output callbacks do not update a different screen/session.
- Preserve explicit slide authorization, transient passphrase handling, quote expiry/slippage, account-selection/focus lifetime, exact-XDR binding, pending/uncertain and recovery semantics.
- Home exposes Send and Swap, and Actions exposes its fixed Swap shortcut, only after the selected Classic signer account has an accepted active balance read. Loading, stale/cache-only, failed and inactive reads disable both transaction entries; successful activation and manual refresh revalidate the Actions state. Entry availability is presentation policy, while Swap assets, quote, preflight, authorization and submission remain independent live guards.
- Strict architecture enforcement adds `features/swap`; UI remains presentation-only. No cache/repository/schema, dependency, signing or submission-capability changes.

## Remaining branch inventory

| Branch area | Disposition after this slice |
| --- | --- |
| Add/details sheets | Already adapted and merged by PR #117; do not overwrite its fixes. |
| SwapAmountInput, account card, result presentation | Adapted and merged by PR #118. Other screens consume shared components only in a later scoped migration. |
| Paired pay/receive editing, debounced automatic quotes and asset exchange | Current follow-up slice: see `s10-paired-swap-quotes.md`; not a full old-branch migration. |
| Route/settings picker, Max and live spendable projection | Route/settings merged in PR #120; the current Max/live spendable follow-up is specified by `s10-swap-live-spendable-max.md`. No old cache or wholesale screen import. |
| Old CachedSpendableAsset/readCachedBalanceSnapshot/rememberSpendableAssets, duplicate balance repositories and Realm schema | Superseded by main; exclude. Cached balance is not spendable or signing authority. |
| Branch-specific Home/account/navigation restyling | Deferred; not required for this Swap presentation slice. |

Provenance: existing Fresnica code and new adaptation only; no Stellar/Xaman source consulted/copied. Automated zero donor collisions is not proof of historical authorship. Validate changed UI and connected submission/recovery tests, types/lint/architecture/provenance/locales and CI. Simulator, physical-device, dynamic-font and TalkBack/VoiceOver acceptance remain unperformed; Stage 9 iPhone System Auth cancellation/retry remains deferred.

## Route/settings parity follow-up (stacked on PR #119)

The Stellar Exchange interaction reference exposes a separate settings surface with route selection and preset/custom slippage. Fresnica retains its quote identity and exact-XDR authority: the settings area can select only an already returned quote and edit explicit slippage bps, while review preparation performs all freshness/limits validation. Current bps presets 10/50/100 represent 0.1%/0.5%/1%; raw custom input is preserved for fail-closed validation. Changing the selected quote never signs or submits. This small UI follow-up intentionally does not introduce the source's legacy cached spendable balance/Max behavior; a separate current-ledger read contract is required. Clean-room UI adaptation based on observed behavior only. Native and screen-reader acceptance remains deferred.

## Interface Flow 1.1 follow-up (2026-12-08)

Decision: Adapt the Fresnica design prototype to the existing S10 form, quote,
review and result; reuse S13 Activity's row/date grouping and details for Swap
history. This is a Fresnica implementation, with no donor source copied.
Phase 8 remains partial; this change does not promote native readiness.

- Default to native XLM as the Pay asset unless the entry point selects an
  asset. Preserve current spendable/Max guards, quote settings, rate, fees,
  slippage and review protections. The review deadline displays the earlier
  of the current quote and prepared transaction deadlines.
- Back and expiry retire the old review, returning to the draft without
  dropping assets or amounts. A fresh quote still requires a fresh review.
  Cancelled OS biometrics never approve the review or open a password prompt.
  A live Swap review permits a fresh, explicit biometric attempt against the
  same reviewed XDR. The signing and submission Capability still enforces the
  original account, network, XDR and transaction time bounds. An in-flight
  submission settles through the existing result/recovery flow.
- Recent Swap history combines network-scoped Activity operations with
  compatible local pending records. A pending transaction recheck uses its
  original hash; the history flow cannot sign or rebroadcast it.
- The production SDK/adapter pins and biometric rollout flags are unchanged.
  Automated, exact-HEAD independent review and native device acceptance are
  separate gates.

## Recent Swap History search

Use the Activity list and detail presentations for recent Swap History. Search
both indexed asset legs, their issuers and the original public hash; filter by
confirmed, failed or awaiting confirmation. The visible list remains a
bounded recent window, not a full-ledger search. A filtered-out pending row
must not hide the independent recovery action. Search, filters and refresh
do not alter any quote, review or signature.
