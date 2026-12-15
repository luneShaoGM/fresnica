# S12 LP exit and independent SDEX orders

Phase 0 foundations reused; guide §7.2 / §7.8, S12 plus the existing unnumbered SDEX product. Adapt / clean-room from product roles (LP list/details/exit and independent open order create/update/cancel), not donor implementation structure. Feature owner: markets; business owners: Liquidity Pool and SDEX. Strict scope: features/markets. Upstream authority: Fresnica 85d6cdfd787d45b6ee35294e38379aa76d213e43, liquidity-pool.md, sdex.md and conformance vectors.

Home asset categories gain Liquidity pools for Classic accounts. Pool shares remain distinct from tokens. List/details show pool identity, share balance and proportional reserve amounts. A failed lookup keeps the position visible with Retry; old display state cannot authorize a write. SDEX is a separate Home route, not Swap, and reuses the shared searchable AssetPicker from merged #204. Open orders preserve exact selling/buying identity; create BUY/SELL uses BASE amount and COUNTER/BASE price, update preserves pair/side and cancel targets the current owned canonical offer. No deposit, pool creation, implicit receiving trustline, charts or fabricated fills.

LP preparation loads live account/pool data; the entire read/build preparation must finish within a conservative 30-second monotonic window. Explicit slippage is 0–1000 bps; UI starts at a visible 50 bps. Integer stroops determine outputs and minima. Exact/all modes supported; all resolves once. Cleanup defaults off and requires all mode, live parameters deriving the selected ID, atomic withdrawal plus pool-share ChangeTrust(0), separate fee/reserve/sponsorship disclosure. Receipt checks capacity without imposing Payment's full authorization rule. Immutable review includes canonical A/B, shares, expected/minimum output, snapshot time/ledger, cleanup, fee and time bounds. Snapshot expiry gates preparation, not later signing of the prepared transaction.

For R17 LP details (Adapt from Stellar's LP overlay), distinguish the account's pool shares, percentage of total shares, and proportional underlying A/B holdings from the pool's total A/B reserves. The view uses the verified account/pool read; unavailable details do not fabricate reserve or ownership numbers. The 25/50/75% shortcuts floor to whole stroops and fill editable exact shares (a rounded zero is disabled). The 100% shortcut uses the original live All mode. Partial selection clears optional share-trustline cleanup; choosing a preset never prepares, signs or broadcasts. The existing live Review remains authoritative after a snapshot ages or holdings change.

SDEX uses a bounded int32 effective ratio before preflight/review/build. Current integer exchange/liability rounding applies, releasing old liabilities for replacement. New offers reserve a potential entry even if immediately crossed; cancel does not require new-asset authorization or historical operation family. No automatic trustline creation.

On opening an existing order, the editor uses its remaining selling amount and its canonical buying/selling price, never a market quote or historical filled quantity. The price field shows an exact decimal where representable at input precision, otherwise the original fraction. Leaving it unchanged preserves both ledger price integers. A read-only counter amount follows the wallet’s integer liability rounding. Before building an update, the live owned offer must still match the opened ID, seller, pair, remaining stroops and both price integers; a changed or filled order leaves the draft on screen and requires an explicit reload and another review. New orders stay blank; cancel still targets the live canonical offer.

Both paths reuse SDK fresh App Passphrase and durable Transaction pending/reconciliation/invalidation. Reviews are immutable, registered by the preparing product instance, independently decoded from exact XDR and account/network-bound. Route/account/network/background retirement invalidates outstanding work. The App-owned monotonic selection revision is captured with the focus epoch and retained through review/signing, so batched A→B→A cannot revive an old confirmation; selector retirement also releases local busy controls. Inputs change only before preparation. Watch-only reads never sign. Uncertain submission offers Check status and blocks replacement for the same pool/order identity until reconciled. Secrets never enter React state/navigation/Realm.

Validation: upstream arithmetic, provider validation, canonical identity, snapshot age/wall rollback, exact XDR/cleanup, reserve/liability boundaries, watch-only/lifetime cancellation, late signing and uncertain recovery. Automated/SDK fixtures are not native product-flow or Testnet execution acceptance. Stage 9 iPhone acceptance remains deferred; no L4 promotion.


## 2026-12-08: New limit order presentation

S12 / Adapt: use the existing S10 asset amount card styles and compact asset
picker for a new order only. Select the trading pair and Buy/Sell before
entering the two asset quantities. Derive the read-only counter-per-base
limit from exact ledger units; block ratios that cannot be represented in
an int32 ledger price rather than silently rounding the submitted price.
The counter quantity is the maximum paid for a full buy or minimum received
for a full sell at the limit; it is not a fill estimate. Changing the pair
clears the quantities; Back from review preserves the draft. The existing Offer capability remains responsible
for preflight, the exact reviewed XDR, authorization, submit and recovery.

Show the transaction fee and the potential XLM subentry reserve as separate
review facts. Recheck the reviewed reserve before signing a new order.
Use the exact confirmed transaction's hash, source and network to read the
offer result; only verified result evidence can distinguish open, partially
filled, and fully filled. A confirmed transaction with unavailable result
evidence remains “Order submitted”, not “Fully filled”. Checks are read-only
and do not sign or resend. Existing edit/cancel, pool and rollout scope is
unchanged. Native layout and real-chain acceptance remain separate.

## Open orders list search

SDEX Orders shows current open offers, not a history of fills or cancellations.
Remove the repeated account card above the list; reads and edit/review actions
still use the current account and network. Filter either leg by its exact asset
identity and search asset codes, issuer addresses, trading pairs or offer IDs
within the displayed snapshot. An arrow (→ or ->) matches selling then buying,
while a slash matches either order. Pair terms must match separate legs, not an
offer ID. Search and asset filtering intersect. Refresh and returning from the
order editor preserve the same-scope selection.

## Open-orders cache

The SDEX Orders list restores a last-verified open-offer snapshot before its
background live refresh. Cached rows remain searchable and filterable, but are
labeled as last checked. A cached empty list is not a live no-orders result;
only a successful full live read (including zero rows) replaces the snapshot.
Background refresh is silent while in progress. If any refresh fails, the list
keeps its last checked rows, scroll and filters, shows the last-known state and
exposes Retry. This also applies to rows previously read live. A successful
live refresh removes the warning and re-enables actions.

The v16 wallet Realm caches only the public offer ID, seller, both exact asset
identities, remaining amount and ledger price ratio, partitioned by network,
local account ID and verified public address. Snapshots expire after 24 hours,
are limited to 4,000 rows and 1.6 million JSON characters, and retain at most
16 partitions. Malformed or out-of-scope snapshots are not rendered. Local
account deletion clears its partitions atomically with the account record.
Only a complete current list read can update the cache; retired reads cannot
write. No balances, pool positions, pending transactions or signing material
are cached here. Last-known rows cannot open the order editor, create, update or
cancel offers. The live preflight and signature checks remain required for
orders that were opened while live. Editing and cancelling both verify that
the exact owned offer still matches the displayed snapshot before creating a
review. If the offer changes before submission, retire the review and require
an explicit reload before reviewing it again.
