# Compact transaction review presentation — 2026-12-02

Baseline: main b87bb8ab6e65cd1e19ad190cbde20277be4b776e (includes #266).
Scope: presentation-only refinement of existing S07, S10, S11, S12, S18,
S19, S20 and S30 Review consumers; S04 authorization policy unchanged.
Clean-room implementation using existing Fresnica UI primitives.

## Presentation contract

- Put exact amounts, asset codes, direction, operation type, destination,
  network, fee, nonempty typed memo, risk warnings and relevant limits first.
  Keep offer price/ID, asset pair, liquidity-pool minimum receipts and cleanup
  consequences visible. Do not infer new transaction semantics in the UI.
- Compact public identifiers for display only. The exact value remains available
  on expansion as selectable text. Existing participant cards retain their
  exact-address actions. Never use abbreviations for matching or signing.
  When compared asset/participant labels would be ambiguous, retain full values.
- Nonessential technical fields (sequence, hashes, snapshot/ledger identifiers,
  claimable ID, path details) may be grouped in expandable details. Preserve the
  complete reviewed values. A dApp origin, full message payload and risk
  warnings must not be truncated or hidden.
- Reuse asset icons, identity cards, ReviewPublicValue and ReviewDetails.
  No change to XDR, network/account binding, transaction intent, expiry,
  signing, submission, recovery or PassphrasePrompt policy.

## Follow-up inventory (not implemented in this slice)

Static source inventory and targeted inspection; no native screenshot or
device acceptance is implied.

| ID | Surface | Candidate improvement |
| --- | --- | --- |
| UI-01 | Activity OperationDetailsScreen | Group technical ledger, contract and issuer fields under details. Keep amounts, operation and counterparties prominent. |
| UI-02 | Markets order list/detail | Compact asset pair identities; emphasize side, quantity and price. Keep exact offer ID accessible. |
| UI-03 | Markets LP list/detail | Compact asset identities and pool ID; emphasize holdings, underlying amounts and exit conditions. |
| UI-04 | Home AssetDetailsSheet | Compact issuers; separate reserve and sponsorship accounting details from balance/availability. Preserve authorization/risk. |
| UI-05 | ManageAssetsScreen list | Compact issuer text; distinguish same-code assets and retain full identity. |
| UI-06 | Send/Swap TransactionResult | Compact transaction hashes; group ledger and secondary details while retaining copy/explorer actions. |
| UI-07 | Claimable/Markets result | Align hash display and result hierarchy with the shared result pattern; preserve uncertain recovery. |
| UI-08 | ContractAssetsPanel | Emphasize code/name/balance; compact full contract identifiers. |
| UI-09 | RequestIngressScreen/RequestDeepLinkScreen | Reuse recipient/asset presentation; preserve exact recipient, amount and memo. |
| UI-10 | dApp uncertain asset result | Compact transaction hashes with full-value access; preserve recovery and warnings. |
| UI-11 | Read-only NetworkSettingsScreen | Avoid duplicated friendly network name/raw ID; retain exact endpoint and diagnostic access. |
| UI-12 | ConnectedDappsScreen | Prefer recognizable account identity over internal account ID fallback; preserve exact origin and permissions. |

First follow-up candidates: UI-01–UI-05. Developer diagnostics, receive QR,
security/recovery and explicit identity-verification surfaces are intentionally
not blanket targets for truncation.

## Evidence boundary

Automated checks cover presentation projections, expansion/collapse, exact
values and existing transaction regressions. Android/iOS layout, accessibility,
native text selection and copy behavior still require product-flow verification.
No L4 promotion or new native acceptance is claimed.

## Single-form and sheet flows (2026-12-28)

- Send keeps recipient, amount, asset and optional typed memo together. Swap
  quotes valid drafts automatically and offers an explicit retry on failure.
  An estimate alone never authorizes a transaction.
- Use the shared review sheet for Send, Swap, offer changes, pool exit,
  Claimable, trustlines and dApp signing. Keep authorization separate from
  review. Closing authorization returns to review while it remains valid.
  Retain the existing expiry, account, network and submission guards.
- A live order may open cancellation review directly. Bind it to the offer
  snapshot. Show the prior remaining amount and price when editing an offer.
  Only a fresh, safe, eligible claim with visible balances can skip details.
- Receive can edit a request in place. Show QR and sharing controls only
  for a valid canonical URI. Keep external request handling separate.
