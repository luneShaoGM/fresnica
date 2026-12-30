# S13 Activity behavior specification

Status: frozen for the Stage 4 S13 Activity closure starting from `main@883cf4667e7246fd88a9718ef4695a92db68ce2f`; amended after operation projection/participants merged at `main@8d3aba7f5aa5875364402e9a87d828dfd66f9345` to bring the previously deferred persistent UX cache into the S13 construction sequence.

Trace ID: `S13` — Activity list/filter/search/detail/participants/offline UX cache.

List-presentation amendment (2026-11-02):
[`s13-activity-list-alignment.md`](s13-activity-list-alignment.md) defines the
user-requested complete alignment inventory and the first implementation slice.
It supersedes this document's no-contact-lookup restriction only for transient,
current-network address-only list names/search. Concrete calendar dates remain;
Today/Yesterday labels are not requested. Trustline limits remain available in
details/search but are no longer presented as monetary changes in list rows.
The existing History, cache, cursor and exact-operation identity contracts remain
authoritative; later operation-family and visibility slices are not implemented
by this presentation amendment.

Detail metadata simplification (2026-11-19): the transaction detail screen shows
Operation type, transaction hash, date and operation-specific information, but
omits the redundant visible Operation ID row. Exact operation ID remains the
internal authority for navigation, History lookup, cache keys, validation,
search and deduplication. This is presentation-only, not an identity change.

Path-history amendment (2026-11-03):
[`s13-path-payment-history.md`](s13-path-payment-history.md) adds successful strict-send
and strict-receive actual-leg projection, Swap classification, list/detail/search
and additive v1 cache payload. Slice 1 merged through #147 at main `c7e525bf...`;
Slice 2 merged through #148 at main `0171f860842b87904761309c749297ddfbf18c83`,
with native acceptance pending. This amendment
supersedes the older unsupported-path restriction only for these validated shapes.

Offer/pool-history amendment (2026-11-03):
[`s13-offer-pool-history.md`](s13-offer-pool-history.md) defines the Slice 3
merged through #149 at main `d6e744a119c9b8eadaab5adc6652d1fabae9112e`:
successful source-owned buy/sell/passive/cancellation intent and actual
liquidity-pool deposit/withdraw reserve legs/shares. It extends read/detail/search
and v1 JSON cache only. Order quantity is not settlement; LP max/min constraints
are not actual reserve changes. Older unsupported family records remain readable
until online revalidation. Native acceptance remains pending.

Claimable/Clawback amendment (2026-11-03):
[`s13-claimable-clawback-history.md`](s13-claimable-clawback-history.md) defines the
Slice 4 merged through #150 at main `61d69a8af760256a84730547cfbbf307d24c4017`.
Successful create/claim/clawback/claimable-clawback projections
preserve exact roles and historical predicate structure; creation funding and
holder clawback quantities remain distinct from issuer issuance/burn and
conditional claimant evidence. Claim and claimable clawback operation records
supply only balance references: historical amount/asset enrichment remains open,
with honest unavailable detail and no list monetary column. Read/cache only;
independent exact-HEAD review, merge and native acceptance remain separate gates.
[`s13-contract-history.md`](s13-contract-history.md) defines Slice 5a merged through #152 at main
`1b8aeb6c64d9dab8cf2a67148f44517a3dab15d5`:
successful invoke/create/upload host identity and reported SAC event summaries,
without inventing complete balance changes from missing or empty events. SDK/XDR
identity decoding stays in Platform; History owns exact event meaning and cache
partition revalidation. No raw arguments/salt are persisted. [`s13-maintenance-history.md`](s13-maintenance-history.md) adds the Slice 5b
merged through #154 at main `f08dba6a3d40e6b9f5537ef97689f7433c643656` for TTL
extension/restoration and exact sequence targets, without money
or guessed affected entries/current state.
[`s13-trust-sponsorship-history.md`](s13-trust-sponsorship-history.md) defines the
Slice 5c candidate for successful trust authorization/flag instructions and
sponsorship scopes, preserving actual parties without money or live-state claims. Remaining
classic families (remaining Slice 5) and failure/visibility rules (Slice 6) remain
open. These amendments supersede older unsupported-family restrictions only for
validated read shapes and never add an S11 write action.

Provenance: clean-room behavior rewrite. Donor Activity/Events surfaces are product-role references only; donor source, repositories, helpers, tests, component structure and resources are not implementation templates.

## Scope and authority

S13 is a read-only product slice over the existing History capability and Horizon authority.

This closure does not modify Payment, Trustline, Signing, Transaction, XDR or Stage 2.5 submission/reconciliation semantics. It does not add any contextual action that writes to the Stellar ledger. A future write action discovered from Activity must be owned by its corresponding Sxx and reuse that capability's review/sign/submit/recovery contract.

Horizon remains authoritative. S13 must not infer complete history from local state, must not fabricate operations, and must not describe pagination as gap recovery.

## Baseline inventory

At the frozen baseline:

- `StellarSdkGateway.loadAccountOperations` reads descending Horizon account-operation pages and derives the next cursor from the last record of a full page;
- History maps stable common fields and specializes `payment` and `create_account`;
- unknown operation types and malformed specialized shapes remain explicit `unsupported` entries;
- Activity appends later pages with operation-ID deduplication, exposes loading/inactive/unsupported/error/empty/refresh/load-more states, and ignores stale requests after account/request changes;
- filter and search are client-local over entries already loaded into the mounted Activity screen;
- operation-details navigation carries only `accountId + operationId`; the detail reloads the single Horizon operation and validates operation identity and account association; the selected exact scoped list DTO can seed a read-only stale detail presentation without changing the ID-only route or promoting it to verified detail cache;
- Activity and details re-read on focus/invalidation revision;
- no persistent History cache, participant model, network-aware explorer action or screen-level Activity UI regression suite exists yet.

PRs after this specification close those gaps incrementally rather than replacing the existing History boundary.

## Page, cursor and ordering contract

The first page is a descending Horizon account-operations page. Later pages use only the opaque cursor returned by the History gateway.

The product order is the gateway order. Feature code must not re-sort operations by formatted date, localized text, amount or operation type.

Merging a later page follows these rules:

1. preserve all already-loaded entries in their current order;
2. append incoming entries in gateway order;
3. deduplicate by stable operation `id`;
4. keep the first loaded copy of a duplicate because ledger operations are immutable;
5. retain the gateway's next cursor even when an overlapping page contributes no new rows, provided the cursor is new to the current accepted pagination chain;
6. treat cursors as opaque tokens: never parse, numerically compare or lexicographically order them;
7. after a successful page response, a defined `nextCursor` advances only when it differs from the cursor used for that request and is absent from the set of cursors already accepted for the current loaded page set; equality with the request cursor or any previously accepted cursor is a pagination cycle and must fail closed as a load-more error;
8. add a cursor to the accepted set only after that page response is successfully accepted, so a transport/load failure can retry the same request cursor without being misclassified as a cycle.

The accepted cursor set is reset when page 1 replaces the page set, including account changes and successful refresh. A short page has no next cursor. Reaching the end leaves the loaded entries visible and removes the load-more affordance.

## Initial load, refresh and error recovery

Initial load failure shows the full Activity error state with a retry action.

Manual refresh may first request existing transaction reconciliation, but reconciliation is best-effort for this read path. A reconciliation failure does not suppress the subsequent Horizon read.

A successful refresh replaces the loaded page set with a fresh page 1 and its new cursor. It does not append the old page set.

If refresh fails after a successful list has already been loaded, the last successful entries remain visible and the failure is retryable. Activity must not erase a previously valid list merely because a refresh failed.

Load-more failure also preserves the current entries and the cursor that failed. Retrying uses that same cursor. A load-more failure must not silently advance pagination.

Changing the selected account replaces the in-memory loaded page set with that account/network partition's cached snapshot, when one exists, and resets filter/search to their defaults. Opening details and returning, or refreshing the same account, preserves the current filter/search. Process restart resets filter/search because S13 does not persist presentation preferences even though it may restore cached ledger entries.

## Persistent UX cache and offline contract

The Activity cache is a replaceable public-ledger UX snapshot. Horizon remains authoritative. Cached data must never be described as complete account history, gap recovery or proof of the latest ledger state.

Ownership remains layered:

- History Capability defines the cache port and normalized snapshot contract without importing Realm;
- `platform/persistence` implements the port, schema, migration/clear policy and atomic storage;
- App composition injects the cache into the History/Activity read model;
- Activity Feature renders cache provenance/freshness state but never imports Realm or interprets persistence records.

Cache partitions are isolated by `networkId + classic account address`. A cached detail is further keyed by exact operation ID. Local account label, secret, signer material, App Passphrase, mnemonic, envelope/XDR and pending-transaction private workflow state never enter the History cache.

A list snapshot contains only normalized History DTOs in accepted gateway order plus its schema version and last successful Horizon update time. Any ready detail projection may be cached only after exact operation-ID and selected-account association validation. This includes specialized entries and explicit unknown-operation or malformed-known-family `unsupported` entries; transport errors, not-found, not-associated and other non-ready outcomes are never cached. Cache writes occur only after a Horizon page/detail result has been successfully accepted. A cache write failure does not turn a valid Horizon result into a product failure; the live result remains usable but is not represented as durably available offline.

The product uses stale-while-revalidate behavior:

1. on mount, focus or process restart, a matching cached snapshot may be displayed immediately;
2. cached content is visibly marked as cached/stale and exposes a localized last-updated value until current Horizon revalidation succeeds;
3. online revalidation requests a fresh page 1; success replaces the in-memory loaded page set, resets the cursor chain and atomically updates the durable cache using the continuity rule below;
4. revalidation failure preserves cached/previously loaded entries and shows a retryable degraded state without presenting them as current;
5. when no matching cache exists, an initial Horizon failure continues to use the full error state;
6. offline mode permits reading matching cached list/detail projections (including the exact accepted list row when a verified detail is unavailable), but never fabricates unavailable operations or silently falls back across network/account partitions. A transport failure preserves the row with a stale notice; an authoritative not-found or not-associated result supersedes it.

Persisted cache is display-only until a successful page-1 revalidation establishes a new in-memory pagination chain. The product must not resume load-more from a persisted cursor or accepted-cursor set. Load-more is therefore unavailable while showing an unrevalidated restored snapshot. This preserves the opaque-cursor/cycle rules and prevents a stale cursor from being presented as continuous history.

Page-1 revalidation does not unconditionally discard a longer durable snapshot. Continuity is established only by stable operation-ID overlap, never by parsing or ordering cursors:

1. the in-memory online page set always starts from the newly accepted page 1 and its new cursor chain;
2. when the fresh page and prior durable snapshot share at least one operation ID, the durable snapshot becomes the fresh page followed by the prior cached suffix after the oldest overlapping fresh-page operation, with operation-ID deduplication and the existing gateway order preserved;
3. when there is no overlap, continuity is unproven, so the durable snapshot fail-closes to the fresh page only rather than retaining a possibly gapped tail;
4. accepted load-more pages extend both the current in-memory page set and durable snapshot only after the existing cursor/cycle checks pass;
5. the final durable snapshot is atomically written and trimmed to the retention bound.

Each `networkId + account` partition retains at most the newest 500 accepted entries. Trimming preserves gateway order and removes older entries/details outside that bound. Cache schema incompatibility or corrupt data clears only the affected replaceable cache partition and falls back to Horizon; it must not affect Account, Signer, Account-Signer Reference or Transaction/pending records.

There is no age-based rule that silently promotes cached data to fresh or deletes the only offline-readable snapshot. Age is always derived from the last successful Horizon update and presented honestly; capacity/schema/account-deletion policies, not a fabricated freshness TTL, control removal.

Submitting or reconciling a transaction marks the matching Activity partition stale and triggers the existing read invalidation path; it does not delete the last usable cache snapshot or mutate a cached operation optimistically. Manual refresh, focus/foreground revalidation and definite offline-to-online recovery may refresh the partition through the same History authority. Deleting a local account removes its History cache partitions. Switching account or network never reuses another partition.

## Search and filter boundary

Activity does not repeat the account name or address above the list. It always reads the selected account and network partition, including when no results match. Use the shared search field above the active filters; clearing text does not reset a filter.

Search and filter operate only over the current loaded set. Before successful revalidation, that set may be the matching restored cache snapshot; after successful page-1 revalidation it is the newly accepted Horizon page set plus pages loaded in the current session.

They do **not**:

- issue a Horizon search query;
- claim to search the account's full ledger history;
- auto-page until a match is found;
- use a local UX cache as authoritative or complete history.

The frozen filters are:

- `all`;
- `payments`;
- `accounts`;
- `trustlines`;
- `other`.

Filter and search combine with logical AND. Newly loaded pages are immediately included in the active filter/search. Clearing both conditions restores every entry in the currently loaded page set without another network request.

Search is case-insensitive for ASCII ledger identifiers and matches stable normalized/presentation fields only:

- localized operation title;
- operation type;
- operation ID;
- transaction hash;
- participant public identities;
- asset code and issuer when present;
- exact ledger amount/limit text when present.

No fuzzy matching, contact lookup or server-side expansion is part of this slice.

## Specialized operation families

This Stage 4 closure specializes the operation families produced by currently closed local-wallet write paths:

### Payment — Horizon `payment`

Stable projection preserves direction, exact amount string, full asset identity and participants.

Participants are:

1. `sender`;
2. `recipient`.

For a muxed destination, the participant display identity preserves the muxed address while the base account identity remains available for account-association logic. Feature code must not reconstruct this relationship from raw Horizon fields.

### Account funding — Horizon `create_account`

Stable projection preserves direction, exact starting balance and participants.

Participants are:

1. `funder`;
2. `created-account`.

### Trustline change — Horizon `change_trust`

Stable projection preserves the exact asset code/issuer and exact limit string for ordinary issued-asset trustlines.

Participants are:

1. `trustor` — the operation source account;
2. `issuer` — the issued-asset issuer.

A zero limit can be presented as trustline removal. A positive limit must **not** be guessed as “Add” versus “Set Limit”, because the operation record alone does not prove whether the trustline existed before the transaction. Positive-limit presentation therefore remains “Trustline changed” plus the resulting limit.

Liquidity-pool-share ChangeTrust and malformed/unsupported asset shapes remain explicit unsupported entries in this closure; S13 must not invent a partial LP product model ahead of S12.

### Other operation types

All other Horizon operation types remain visible as explicit `unsupported` entries with stable common fields. They are grouped under the `other` filter.

Unsupported entries must never be dropped merely because the app lacks a specialized family projection.

Future Sxx slices may add their corresponding read projection independently. S13 does not pre-implement every Stellar operation family before the owning product capability exists.

## Participant model

Participants are stable History DTO data, not Feature inference.

Each specialized participant has:

- a semantic role;
- a public ledger identity for display;
- an optional base account identity when a displayed muxed identity differs from the account used for association.

Participant order is semantic and stable per operation family as listed above. The same public account may appear under more than one role when the ledger operation genuinely has multiple roles.

The common `sourceAccount` remains a separate operation field. Unknown operations do not fabricate participant roles from fields whose semantics S13 does not understand.

No secret, signer material, local account label or contact/private metadata enters the participant DTO.

## Detail and warning contract

Operation detail always reloads the single operation through History, validates exact operation ID and selected-account association, and distinguishes:

- loading;
- transport/error;
- not found;
- not associated;
- unsupported account;
- ready specialized entry;
- ready unsupported entry.

Specialized details show common fields plus family fields and participants.

An unsupported operation-type entry shows an explicit localized unsupported warning and common ledger fields. A malformed known-family entry shows an explicit localized “details unavailable for this operation shape” warning rather than pretending it belongs to another family.

Warnings are descriptive read-model warnings only. They are not transaction-security verdicts and must not trigger ledger writes.

## Network-aware transaction explorer

The detail surface may offer one read-only **View transaction in explorer** action when the current network and transaction hash are supported.

Ownership is explicit:

- **History Capability** owns only the normalized public ledger fields, including `transactionHash`; History DTOs never contain explorer URLs or invoke external navigation.
- **Network Capability** owns explorer policy. Given `networkId + transactionHash`, it validates the public transaction hash, applies the configured network-to-explorer mapping and returns either a trusted HTTPS URL or no action. Activity must not duplicate this mapping.
- **Activity Feature** consumes that optional projection and decides only whether to render the localized explorer action; it does not build URLs and does not call React Native `Linking` directly.
- **Platform** owns the external-navigation side effect behind an injected external-URL port. App composition wires the Network Capability projection and Platform opener into the Activity surface. The Platform opener does not reinterpret network policy or rewrite the URL.

Frozen Network Capability mapping:

- `stellar-testnet` → `https://stellar.expert/explorer/testnet/tx/<transactionHash>`;
- `stellar-mainnet` → `https://stellar.expert/explorer/public/tx/<transactionHash>`.

Unknown/custom networks return no explorer projection until their explorer policy is configured. The Feature and Platform layers must not guess a public-network URL.

The Network Capability offers an explorer URL only for a valid 64-character hexadecimal transaction hash and an allowlisted HTTPS explorer origin/path for the selected network. Callers never pass a prebuilt explorer URL into this policy, and History DTOs never persist one. The returned URL must use the exact frozen origin/path prefix for the selected network, contain no caller-controlled query or fragment, and append only the validated public transaction hash. Opening the explorer sends only public network context encoded in that URL and the public transaction hash.

Frozen external-open behavior:

- the Platform boundary is an injected asynchronous external-URL opener. It receives only a Network-Capability-projected trusted URL, performs the OS external-navigation attempt and either resolves or rejects; it does not call another explorer, rewrite the URL, copy it to the clipboard or silently fall back to an embedded browser;
- unknown/custom network or invalid transaction hash means **no explorer action**. This is an unsupported projection, not a user-visible open failure;
- while one open attempt is in flight, the Activity action is disabled/busy so repeated taps cannot launch duplicate external intents;
- a successful open needs no success toast and does not mutate Activity/History state;
- an open rejection is non-blocking: remain on the same operation detail, preserve the loaded/cached detail and explorer action, surface localized inline failure copy and allow the user to retry the same trusted URL;
- external-open failure never becomes a History load/refresh error, never clears cache, never changes cursor state and never triggers Payment, Trustline, Signing, Transaction or recovery behavior;
- Activity may announce the localized open failure through the existing React Native accessibility-announcement pattern, but it must not expose raw platform error text to the user.

This action is read-only. “Send again”, “remove trustline”, “claim”, “cancel offer” or any other ledger mutation is outside S13.

## Localization, formatting and accessibility

History DTOs retain exact ledger strings. Formatting belongs to the product surface.

All new titles, family names, participant roles, warnings, filters, retry states and explorer copy enter all three locale dictionaries.

For the explorer surface, the Feature owns localized visible action copy, opening/busy copy when needed, and open-failure copy in `en`, `zh` and `zh-TW`. The Network Capability and Platform opener return no user-facing prose. Raw URLs and raw platform errors are not used as localized labels or failure messages.

Dates use the active locale. Amounts/limits use the existing localization/number-formatting boundary without floating-point policy in History.

Interactive rows, filter controls, search, retry/load-more and explorer actions require explicit accessibility roles/labels/states where the native primitive does not already expose sufficient semantics. The explorer action is one button with a localized accessibility label and exposes disabled/busy state while opening. Open failure remains visible inline and is announced using the existing accessibility announcement pattern; the failure message must not wrap the explorer action inside one parent accessibility element or remove the action from focus order. No fixed-height container may truncate explorer action/failure copy under dynamic font.

Dynamic-font layout and TalkBack/VoiceOver traversal are aggregate acceptance items. Exact focus order is not claimed closed without trustworthy platform evidence.

## Required incremental PR order

After this spec PR, implementation remains split:

1. **History/read-model integrity:** cursor progression guard, stable merge/order tests, refresh-preserves-data failure state, load-more retry behavior.
2. **Operation-family projection:** stable participant DTO plus `change_trust`; existing payment/create-account remain compatible; unsupported fallback stays explicit.
3. **Cache/repository integrity:** Capability-owned cache port, Realm schema/repository, network/account isolation, atomic accepted-snapshot writes, 500-entry trimming, reopen/corruption/account-deletion coverage.
4. **Cache hydration/offline product state:** cached list/detail hydration, stale/last-updated presentation, background page-1 revalidation, no-cache and cache-write failure behavior, offline/read-retry/restart coverage; persisted cursors never resume pagination.
5. **Filter/search closure:** add trustline filter and test current-loaded-set search/filter across cached hydration, successful revalidation, pagination, clearing conditions and refresh.
6. **Product hardening:** detail warnings, network-aware explorer, screen-level retry/error regression coverage, three-language copy, dynamic-font/accessibility fixes.
7. **Aggregate evidence:** fresh Android+iOS `online load → restart/cache hydrate → offline list/detail → reconnect/revalidate → pagination → filter/search → detail → participants → refresh/retry`.

Each implementation PR must preserve the read-only S13 boundary and must not modify Payment, Trustline write semantics, Signing, Transaction, XDR or recovery.

## Aggregate acceptance boundary

S13 may be considered for promotion from `L3 partial` to `L3 / L4 partial` only after both Android and iOS prove the frozen aggregate sequence against production History/Horizon/Realm wiring, including honest cached/offline presentation and successful revalidation.

A successful aggregate does not by itself establish L4. Required repeatable aggregate gating and trustworthy platform-level screen-reader focus-order depth remain separate L4 evidence.

S13 Slice 5c merged via #157 (`d1585ac1ecea0dfd081de5f8528c6289ffa92e91`).
Slice 5d candidate adds operation-only account data history (name, no content or
add/update/delete inference), specified in `s13-account-data-history.md`.
Current maturity and native acceptance remain unchanged; other classic families,
failure/visibility, constructor variants, amount enrichment and imagery stay open.

## Detail presentation amendment (owner request, 2026-11-12)

S13, existing Phase 0 foundations, Adapt / clean-room; Feature presentation and
shared AccountIdentityCard only, with no maturity promotion. Payment, path payment
and account-creation details show signed quantities instead of a Direction row:
incoming +, outgoing −, self/neutral unsigned. Path details retain both exact
actual legs, with − sent and + received. Payment/account-creation quantities
appear once in the hero. Asset codes stay with quantities; redundant payment
Asset rows and issuer/counterparty/source cards are removed. Payment keeps
the full asset identity as compact selectable text below its hero amount; each
path leg includes its own full asset identity below the actual quantity.
Issued identities display exact case-sensitive code:issuer with the complete
issuer address; native XLM is explicitly labeled as a native asset. These texts
wrap without line caps, preserving same-code/different-issuer and native/issued
XLM distinctions without additional participant cards. These transfer
families show only their two exact participant roles/identities, including muxed
identities without substituting base addresses. Trustline details likewise reuse
their existing trustor/issuer pair without duplicate source/issuer cards; their
nonmonetary asset/limit fields remain. Other operation-specific evidence and
warnings stay intact. Contract-event quantities carry incoming/outgoing signs
instead of a separate direction row, without inventing signs for neutral/self.
Cards in details align with the page's horizontal inset. Actionable participant
cards show a decorative trailing ellipsis and localized more-actions accessibility
hint; the whole existing card opens the same menu. No extra ledger action,
identity lookup, secret exposure, or network request is introduced. Automated
presentation checks and simulator/helper evidence do not imply native acceptance.


## Compact operation details (owner request, 2026-11-24)

S13, Stage 4; Phase 0 passed and existing theme/component foundations reused.
Decision: Adapt / clean-room of the Activity detail role, driven by the owner's
new layout decision, not a donor-source port. Feature presentation, existing
shared UI and the App composition of the public clipboard port only.

- Compact actionable participant cards place the name and shortened address next
  to the avatar, with role/source and the existing action indicator on the right.
  The original contact/identity lookup and action menu stay authoritative.
- Transfer details display other exact participant identities; the currently
  viewed exact identity and its roles remain available in a collapsed
  participation disclosure instead of a redundant card. Another local account
  is still a counterparty. Preserve distinct muxed identities even if they share
  the viewed base account. Non-transfer operation evidence and roles stay visible;
  the current account is shown as plain evidence rather than an actionable card.
- Payment and both actual path legs retain exact amounts and asset codes, with
  existing TokenAssetIcon (including current metadata consent/cache policy).
  Sent/Received replace the longer labels. Expanding an amount exposes the full
  selectable asset identity, including native-vs-issued XLM and same-code issuers.
  No change to direction, quantity, history projection or cache contracts.
- The recorded date/time (including seconds), operation type, any projected
  recipient memo and exact explorer target remain visible. The transaction hash
  uses the shared public-address shortening rule and a labeled copy action that
  writes the complete original hash with accessible success/failure feedback.
  No operation ID row is reintroduced. Historically, fee was not projected by the then-current
  History model; do not invent a value or introduce a ledger read in this slice.
- Preserve exact operation/account/network association, fail-closed explorer,
  cache/stale states and all unrelated family-specific evidence. No new ledger
  write, navigation identity, permission, signing or persistence change.
  This amendment supersedes the earlier always-expanded transfer asset identity
  and always-visible transfer participant presentation only.

Acceptance: automated rendering, copy success/failure, full identity disclosure,
local-account/other/muxed/self roles and existing contact interactions; actual
native small-screen/font-scale, theme and accessibility checks remain separate.

### Shared copy feedback accessibility (2026-11-24 follow-up)

PR #233 Work review identified a non-blocking iOS announcement gap. For both
account-address and transaction-hash copying, the existing shared
`CopyAddressButton` announces the same localized success/failure message on
iOS after each completed clipboard attempt; Android retains its polite live
region without a second explicit announcement. No raw error or copied value
is announced. Late completion after the keyed component unmounts does not
announce or update the removed row. Clipboard contents, retry behavior and
existing visual feedback remain unchanged. Native VoiceOver/TalkBack
acceptance remains separate from automated platform-branch tests.

### Transaction details presentation (2026-12-15)

S13, Phase 10, Adapt, clean-room. The owner-provided receipt design guides the
Activity detail layout. Show outcome below the amount. For payments show a
smaller asset code and a cached domain when enabled, otherwise a compact issuer
or native label. Preserve full asset disclosure and exact participant actions.
Transfer counterparties use compact rows. The viewed identity stays collapsed.
Group the original payment/path code and full selectable hash with copy under
Technical details. Keep the explorer action outside it. Do not restore operation
IDs or infer settlement from the hash. This updates presentation only.

## Final Activity presentation and journal review (2026-12-28)

S13 / S22; Stage 4, adapt, clean-room current Fresnica implementation.
Reuse the existing public submission journal (the same receipt authority used by Swap), never write or resubmit a transaction from Activity. Show exact network/account/source local receipts with a distinct local identifier and status; any displayed payment amount/recipient derives from the existing reviewed intent, not indexed movement. No synthetic Operation or journal row enters History cache or the indexed-operation read path. Exact terminal indexed hashes replace only the local summary, preserving every independently indexed operation. Local receipt state is read-only and may be rechecked by the existing reconciliation coordinator. Amount filters apply to executed amounts only (not local intent), and the comparison/value form submits or clears the pair atomically. User-address preview collisions expand and the visible short address is searchable. Technical operation codes remain available under the existing technical disclosure; background detail revalidation is silent, unlike explicit refresh.
Native and real-transaction acceptance remain separate from this source and offline regression change.

### W45 transaction-detail design alignment (2026-12-28)

Source: [Operation details preview](https://pixman022.github.io/fresnica-ui/fresnica-flow-preview-20261130/mobile-transaction-details.html?tx=received-usdc&audit=W45&lang=en&theme=system), `mobile-flow-index.js` selector and `mobile-activity-flow.js` renderers. All 35 options are represented by real `OperationDetailsScreen` layout regression cases, not mocked screens in the application.

| Preview variants | Shared presentation and per-family fields |
| --- | --- |
| received-usdc, sent-xlm | Single token artwork, signed semantic amount, exact issuer/native identity, compact clickable both-party rows; own wallet read-only; historical memo not an actionable memo. |
| swapped-xlm | Two exact legs, token art, divider and issuer identity, no repeated identical own parties; distinct muxed identity remains. |
| pending-swap (pending and reconcile-error) | Pending/unconfirmed status, no invented executed quantity (unrecorded legs), original hash/status check; never resubmit. |
| trust-usdc | Title/status only; limit and asset, trustor and issuer cards. |
| offer-usdc | ID, instruction quantity, selling/buying identity and presentation-only price; exact rational retained under technical details. |
| pool-exit | Pool ID, shares, ordered reserve amounts/issuers; no duplicate hero. |
| account-create | Actual starting XLM, two separate participant roles. |
| contract-call, contract-create, contract-constructor, contract-upload, contract-events-unavailable | Nonmonetary hero; host/deployer/contract/function where evidenced, event-specific signed amounts and routing identity, capability and missing-evidence notices. |
| failed-payment | Failed title and attempted-operation warning, proven parties only; no applied amount. |
| claim-created, claim-received, claim-unknown, claim-clawback, clawback | Only known quantity in hero; condition(s), exact IDs, role cards, evidence/missing/burn notices. Unknown amount is not zero; issuer isn't treated as recipient of a burn. |
| trust-authorized, trust-flags | Only actual authorization/flag fields, exact trustor and issuer; title does not repeat the same authorization. |
| sponsorship-begin, sponsorship-end | Both actual roles, historical notice, no amount. |
| account-options, account-merge, sponsorship-revoked, historical-inflation | Exact control parameters and source/subject, no duplicate merged source; full address/identifier recoverable. |
| data-change, extend-ttl, restore-entries, sequence-bump | Only recorded maintenance fields and historical explanation, no pretend payment. |
| unsupported-shape, missing, not-associated | Explicit unsupported/empty/error; never substitute another operation. |

Common hierarchy: compact title, monetary summary only when appropriate, outcome, operation-specific cards/necessary explanation, time/type, participant cards, collapsed technical details (exact ID/code/hash; no synthetic local operation ID), explorer action. Unambiguous addresses are abbreviated, full values remain inspectable and always retained; collisions in paired identities are shown in full. Actual evidence, cache scope, existing network and transaction-reconciliation semantics remain unchanged. Design fixtures are not added to the app or sent to a chain.

Owner refinement: technical detail disclosure opens by default but can still collapse. The transaction hash uses the same short public-identifier projection as other copyable hashes, with a shared inline copy icon that copies the complete exact value. Explorer is the rightmost shared header icon (refresh stays available where applicable); unavailable or invalid URLs have no Explorer action, opening reports busy, and an open failure remains visibly retryable. The successful status is the compact green Success badge; pending and failure remain distinct. These changes affect the shared Activity/Swap history detail surface, not the signing or recovery path.

Owner's all-type visual acceptance refinement: use one grouped business-details box (including timestamp) and a separate technical disclosure, with shared row boundaries only *between* items. All account roles use embedded compact account identities; actual classic participants retain their exact contact-sheet actions, and unsupported/routed identities retain read-only copy. Assets are distinct identities (token artwork, exact code, available cached name, 4+4 issuer preview, exact issuer on expansion); trustline and offer issuer are not user accounts. Pool reserves and contract effects use the same asset identity row with exact quantities. Offer/pool/claimable/operation/reference IDs and transaction hash share the 4+4 identifier row and full-value copy icon. Remove redundant historical explanatory paragraphs; preserve meaningful pending/no-resubmission, failed, unsupported, missing evidence and burn warnings. No ledger data, association or amount-validation semantics change.


### Unified post-action detail layout (owner-approved 2026-12-29)

This refinement supersedes the earlier collapsed/expanded **Technical details**
disclosure and separate business/technical cards. Activity uses one always-visible
`TransactionDetailsSection` card. Signing and other result screens retain
their existing behavior.

1. Center title, status, asset summary and recorded time. Keep From/To outside
   the existing compact participant card. Keep Explorer in the header.
   Omit generic Source account only for a full classic address matching the
   viewed account exactly. Apply this also to the matching Trustor on change_trust.
   Keep routed, distinct and uncertain identities. Preserve business roles such
   as From/To, authorization Trustor, creator, claimant, holder, sponsor,
   beneficiary, merge endpoints and deployer. Fee payer is decided independently.
2. Use one flat list. Show operation-specific fields and related identifiers,
   typed memo if present, transaction fee and any distinct or required payer,
   network, result code if available, indexed Operation type (exact code),
   Ledger, multi-operation count and transaction hash last. Omit missing
   ledger and never fabricate indexed fields for local receipts.
3. Path payments and swaps show both legs once, retaining direction labels
   for screen readers. Actual credits use + and the positive color, debits
   use − and the same negativeStrong color as Activity, including reserves, pool shares and contract
   events. Activity rows with multiple amounts show one signed amount and asset
   code per line with the same trailing token icon as single-asset rows. Zero, self and neutral amounts have no sign. Keep subdued labels
   on unfilled order quantities and estimates. Failed operations
   retain a type title and a separate Failed badge without executed amounts.
   Swaps show actual signed amounts. Unfilled offers show unsigned
   requested and estimated legs. Show signed fills only with verified evidence. Use the same reversible Rate
   row. Cancellations identify assets without a synthetic trade or rate.
4. Keep Operation ID for internal selection only.
   Other public identifiers retain the shared abbreviation and exact full-value
   copy action wherever available; any existing selectable full identifier and
   original explorer/reconciliation action remain intact. Distinct issuers,
   participant identities, amounts, fee and authorization evidence must not
   disappear in the name of visual simplification. Receipt metadata (ledger,
   result code, authorization and captured memo where present) precedes the
   hash; do not add purported ledger/time data that the result lacks.
5. Retain only essential reconciliation, missing/unsupported and safety
   information; no static post-hoc teaching cards on successful historical
   operations. A failed result cannot display applied amounts; an uncertain
   result must not encourage resubmission. Keep the existing evidence-first
   ordering of recovery-specific result content where it prevents ambiguity.

Activity combines the business fields, context and identifiers in one card.
For reserves and contract effects, show the signed quantity followed by the
asset name, icon and optional issuer control. Keep the asset group together
when wrapping. Each row names its asset once. Synthetic cases reside only
in automated tests.

Explorer placement (same owner-approved 2026-12-29 refinement): on any
transaction history or receipt screen with an actual validated original
transaction hash and existing authorized network-specific Explorer projection,
use the shared `headerExplorerAction` in the upper-right title bar. When other
header actions exist (Refresh, Check status, Swap History), preserve their
semantics and put Explorer last. Do not repeat an equivalent bottom button.
Opening shows busy feedback, prevents duplicate output and respects the
existing capture-session/lifetime guard; failure remains retryable. Never
manufacture a hash or URL or add Explorer when the necessary existing network
capability or output permission is absent. Keep Done, recovery and all pre-sign
review controls unchanged.


#### Authoritative transaction context (2026-12-29)

The shared `orderedPostActionDetails` module composes business fields, context,
and exact identifiers in that order. The Activity-specific
`historyDetailContext` builds every operation family's applicable context from
its evidence (known selected Mainnet/Testnet, included ledger, recorded time,
Memo, transaction operation count if greater than one, actual whole-transaction
fee and explicitly evidenced fee payer). The exact order above applies to every
operation. Fee is the one required status row: show actual confirmed charged
fee only with evidence, otherwise Unavailable for indexed/terminal receipts
and Unconfirmed for pending journal records. All other unknown optional fields
remain absent; no fabricated amount (including zero or a reviewed fee limit). Transaction-level Memo belongs
to its receipt only; a display-only Memo is never an action or recipient alias.
The previous transfer recipient-context restrictions remain unchanged.

Source: the existing Horizon account-operations and operation-detail calls
already join transactions. See Stellar's
[transaction object](https://developers.stellar.org/docs/data/apis/horizon/api-reference/resources/transactions/object)
and [fee-bump guide](https://developers.stellar.org/docs/build/guides/transactions/fee-bump-transactions).
Read a small public allowlist from the joined transaction only when its real
64-hex hash and success state match the selected operation. Retain exact
`fee_charged` in canonical decimal stroops, not `max_fee`, base fee,
review limit, live estimate or a divided amount. Require a valid included
ledger; number inputs must be safely representable integers, and strings
within the signed-64-bit stroop range retain exact precision. The UI converts
with integer arithmetic to XLM and labels it **Transaction fee** (whole
transaction, never each operation). For multi-operation transactions show
the actual operation count following the chain identifiers. In a fee-bump, a valid outer hash
with distinct inner hash can establish the outer fee; an inner-view marker,
malformed or conflicting envelope relationship cannot. Never present an
inner-view zero as the outer fee. A fee payer is displayed only when the
joined response explicitly identifies the valid payer; operation sender,
recipient and current wallet never substitute for the fee account. Omit the
payer row when its full address matches the current operation source, regardless
of card visibility, operation count or fee-bump status. Keep a distinct payer
immediately after the transaction fee even if also a participant. An
included failed transaction may have a real fee even though no operation
amount was applied. No signing or fee-selection behavior changes.

The evidence is an optional normalized public DTO field in the existing
bounded v1 JSON History cache; no database schema migration, additional
HTTP request, per-row serial lookup, raw XDR, private workflow material or
cross-network/account cache sharing. Validate exact operation/hash and network
account association as before. Legacy records omit unavailable metadata and
can gain compatible evidence from their exact authoritative detail; a cached
Claimable effect proof cannot overwrite a fresh independently bound transaction
fee. Contradictory cache-detail fee evidence is not silently combined.
A joined response with missing data still yields its ordinary operation.
Local journal rows without actual fee evidence retain the original intent,
hash and status and show fee availability. Do not change transaction submission
or biometric authorization to obtain display data.

Regression expectations: canonical raw HTTP and SDK join projections;
ordinary/multi-operation/failed/fee-bump and malformed/absent/unsafe-number
evidence; no extra HTTP request; exact-ID cache upgrade and isolation;
supported operation families with and without authoritative-shaped context,
and real operation DTOs without invented payer, memo or fee.
