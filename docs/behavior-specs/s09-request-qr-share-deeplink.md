# S09 Request / QR / share / deep-link behavior specification

Status: frozen for the Stage 5 S09 construction sequence starting from `main@2a4476e0e8d842c412ca94a1874c42490a5e09a5`.

Trace ID: `S09` — Request / QR / scan / share / paste / deep link.

Related IDs: `S08` owns muxed/M-address semantics and remains blocked on a shared destination contract; `S27` owns camera/share/clipboard/deep-link platform roles.

Provenance: clean-room behavior rewrite. `origin/Stellar@bd0f4540b2496a57314e4e29bc6fcf8ff691b60f` is a product-role reference only. Donor source, helpers, component structure, tests and resources are not implementation templates. Stellar SEP-7 is the protocol authority for `web+stellar:` request syntax.

## Scope

Stage 5 S09 closes the public receive/request loop:

- build a public payment request for one local Classic account;
- optionally include exact amount, exact asset identity, supported memo and a short request message;
- render the same canonical request as copyable text, system share payload and QR content;
- parse pasted, scanned and OS deep-link input through one typed parser;
- route an accepted inbound payment request into the existing Send product flow for explicit review and authorization.

This slice does not add transaction signing from a URI, callbacks, verified remote origin, muxed destinations, path-payment conversion, dApp browser behavior, secret import, optimistic ledger state or a second submission pipeline.

## Authority and layering

The request URI is public product data, not transaction authority. An inbound URI may prefill Send form intent only. The existing Payment capability must still prepare the exact transaction, exact-XDR review remains the authorization boundary, and the existing Signing/Transaction/Stage 2.5 recovery pipeline remains unchanged.

Ownership is split as follows:

- a Request domain module owns canonical request DTOs plus SEP-7 pay build/parse rules;
- Feature code owns form state, localized presentation and explicit user actions;
- App navigation owns account/network routing and cold/warm deep-link composition;
- Platform ports own QR rendering, system share, clipboard access, camera scan, a system photo-library QR pick and OS deep-link ingress;
- Payment remains authoritative for whether the eventual outbound payment is executable.

Feature/domain code must not import React Native camera, Share, Clipboard or Linking APIs directly.

## Account eligibility

Request is available for a visible Classic `G...` account on the active network, including watch-only accounts, because creating or sharing a receive request does not require signing.

An inactive Classic account may request native XLM so a payer can activate it through the existing Payment/CreateAccount semantics.

Contract accounts and any identity kind outside the current Classic account contract fail closed.

Request must not synthesize or expose a muxed `M...` receiving identity. Muxed identity support remains S08 work.

## Home Receive

Home opens Receive in the shared bottom sheet for the active visible Classic account, including watch-only and inactive accounts. The sheet identifies the network, displays the full public address and copies that exact address on demand. Pull down from the handle or the Receive title and network header to close it. Its QR encodes the same raw address. **Create request link** closes the sheet and opens the existing Request form for that account. Dismissal and account or network changes retire the sheet's actions.

This adapts the address, QR and request-link roles of Stellar's ShareAccount overlay using Fresnica components, the existing account-selection guard and the public clipboard port.

## Mainnet XLM fiat entry (R02 / Phase 7 Request follow-up)

Clean-room Adapt of the Stellar Request amount-entry role. Request owns the draft UI; the existing valuation capability and CoinGecko port own quote input, and Request still owns all URI generation. This slice does not promote native-device acceptance or enable fiat input in Send.

A fixed native XLM Request on Mainnet can open a fiat amount draft in the existing display currency (USD/EUR/CNY). The draft snapshots one fresh quote. Later background quote updates do not alter that draft. An expired quote (five minutes from the provider timestamp) blocks conversion until an explicit new-quote choice; returning to XLM keeps the previously committed XLM amount. Fiat text supports up to two decimal places and is converted directly from the quoted rate using integer arithmetic and nearest-stroop rounding. Zero or values above the Stellar amount limit are rejected. The user sees the exact XLM preview before applying it. While the fiat draft is open, QR, Copy and Share are unavailable. Applying the preview writes only the exact XLM amount into the existing Request form. No quote or fiat amount becomes a URI field. Testnet and issued assets retain their existing input contract.

## Canonical outbound SEP-7 pay request

The canonical outbound URI uses `web+stellar:pay` and contains only fields owned by this product slice.

Required:

- `destination` — exact selected local Classic public address.

Optional:

- `amount` — positive decimal, at most seven fractional digits, no greater than `922337203685.4775807` XLM/asset units (the signed-int64 Stellar amount ceiling of `9223372036854775807` stroops), preserved as an exact decimal string;
- `asset_code` + `asset_issuer` — always present together for an issued asset;
- `memo` + `memo_type` — always present together for a selected memo;
- `msg` — untrusted human-readable request context, maximum 300 characters before URL encoding;
- `network_passphrase` — omitted for Stellar Public Network and required for every non-Public network.

Parameter ordering may be canonicalized by the builder, but consumers must rely on typed fields rather than raw query order.

The builder never emits `callback`, `origin_domain`, `signature`, `xdr`, `replace`, secret material, app passphrase, mnemonic, signer envelope, local account label or internal account ID.

## Amount and asset rules

Amount is optional. Selecting “no fixed amount” removes the amount field entirely; it must not serialize as zero or an empty parameter.

A fixed amount must satisfy Stellar seven-decimal precision, be greater than zero and be no greater than `922337203685.4775807`. This is the same signed-int64 stroop ceiling enforced by the authoritative Payment validator (`9223372036854775807` stroops). Builder and parser validation must derive the bound with exact decimal-to-stroop arithmetic; binary floating point must not determine either precision or range.

The first implementation may offer only:

- native XLM; and
- ordinary issued assets that the selected receiving account currently exposes as receivable through authoritative account/balance state.

Issued-asset identity is exact `code + issuer`. Asset code case and issuer address must not be inferred from display text. Liquidity-pool shares are not Request assets.

An inactive account exposes only XLM. Request does not create a local trustline, infer issuer-self redemption, or claim an asset can be received when current authoritative state does not prove it.

Failure to load the asset choices does not make the public address unavailable; the user may still create an address-only or XLM request.

## Memo and message rules

S09 supports no memo, Text, ID and Hash memo using the same canonical domain rules frozen by S07.

SEP-7 wire encoding is explicit and does not redefine those domain values:

- Text uses the canonical UTF-8 text value and URI percent-encoding;
- ID uses the canonical unsigned decimal string and URI percent-encoding;
- Hash starts from the S07 canonical 32-byte value represented internally as 64 lowercase hexadecimal characters; the SEP-7 `memo` parameter carries those exact 32 bytes as base64 and then URI percent-encoding;
- inbound `MEMO_HASH` must decode from base64 to exactly 32 bytes and is projected back to the S07 canonical lowercase hexadecimal value before it reaches Send/Payment.

Invalid base64, a decoded Hash length other than 32 bytes, or any non-canonical domain value fails closed. The builder/parser must never serialize the 64-character hexadecimal display form directly as the SEP-7 Hash wire value.

`MEMO_RETURN` is not supported because the current Normative Payment contract does not support it. It must fail explicitly rather than being reinterpreted as Hash, even though SEP-7 defines a wire representation for it.

A request message is not a transaction memo and is never placed on-chain by Request itself. It is public, untrusted text carried in the URI and must not be rendered as verified merchant identity or executable content.

## Share, copy and QR contract

Copy, system Share and QR render the exact same canonical URI string produced by the Request builder.

The Request form shows the QR automatically whenever the current draft yields a displayable canonical URI. Draft changes replace it immediately. Invalid drafts remove it. Very long links beyond QR byte-mode capacity still support Copy and Share, with a localized explanation in place of the code. The address QR and clipboard action belong to the separate Receive sheet.

System share cancellation is not an error. A platform share failure remains on Request, preserves the generated URI and shows a localized retryable failure. React Native's Android system Share contract always reports `sharedAction` after the chooser returns, including after dismissal, so that result is **unconfirmed**: the Request screen must not announce successful delivery or show a share error, and the user can share again. iOS retains the explicit shared/dismissed outcomes. Unrecognized platform outcomes are also unconfirmed, not successes.

Clipboard writes contain only the canonical public request URI. Request never reads the clipboard automatically.

QR rendering is presentation only. The QR component receives an already validated canonical public URI and must not reconstruct request semantics.

No analytics, logs or diagnostics may record the full outbound request URI when it contains memo/message text.

For inbound paste, scan or deep-link input, the privacy rule is stricter: no analytics, logs or diagnostics may record the full raw URI/content for any parser outcome, including accepted, malformed, unsupported or unknown input. This blanket rule applies even when the parser sees unknown query parameters, an arbitrary URL, a Stellar secret seed, a mnemonic or plain text. Stable diagnostics may record only non-sensitive category data such as carrier (`paste` / `scan` / `deep-link`), parser outcome kind, supported/unsupported feature category and failure class; raw input, raw query values and secret-like substrings are never diagnostic fields.

## One inbound parser for paste, scan and deep link

Paste, camera scan and OS deep-link ingress must call the same parser and produce the same typed result for identical input.

The Stage 5 parser accepts:

- an exact Classic `G...` destination as an address-only payment intent;
- `web+stellar:pay?...` with the supported fields defined below.

Everything else is rejected or explicitly classified unsupported. Entry point must not change protocol interpretation.

## Inbound validation and unsupported SEP-7 forms

For `web+stellar:pay`, destination is required and must be a Classic `G...` address under the current Fresnica Payment contract.

Recognized amount, asset, memo, message and network fields use the same canonical rules as outbound Request. Asset code and issuer, and memo value and memo type, must appear as complete pairs.

Duplicate occurrences of any recognized semantic parameter fail closed to avoid ambiguous parser behavior.

Network interpretation is explicit:

- absence of `network_passphrase` means Stellar Public Network;
- a non-Public request must carry its exact network passphrase;
- the request is accepted only when its resolved network exactly matches the app's current network.

A network mismatch is a blocking product error. S09 never silently switches network from an external request.

The following are explicitly unsupported in this Stage 5 slice:

- muxed `M...` destination;
- `web+stellar:tx`;
- `callback`;
- `origin_domain` or `signature`;
- `MEMO_RETURN`;
- path-payment/source-asset conversion;
- unknown `web+stellar` operations.

Unsupported protocol features remain distinguishable from malformed input so later Sxx work can extend them deliberately.

## Inbound route into Send

An accepted inbound payment intent never signs or submits by itself.

Scan, explicit paste, and system links use the same payer eligibility rules. The wallet checks visible Classic accounts on the already-approved network that have a supported protected signer, and confirms from live ledger data that each can cover the exact asset and amount plus the native fee and reserve. For an open amount it requires a positive spendable amount after fees. The wallet shows only verified payers and requires a tap on the chosen account even if there is just one.

The selected account is revalidated against the exact public address, current wallet state, and live ledger before the existing Send form opens. The router does not update the default account or network, change issuer, convert assets, or create a path payment. Destination, amount, exact asset identity, and Memo come from the original parsed request. The normal Send review and explicit signing step still apply.

The optional `msg` may be displayed as untrusted request context but never changes Payment preparation, duplicate-intent identity or the exact transaction.

If no eligible local source account exists, the app shows a stable blocked state and does not fabricate a Send route. A lookup failure does not imply ineligibility: when it prevents finding a payer, the user can retry the same request without scanning or opening it again. If only some accounts could be verified, those choices are shown with a note.

## Cold start, lock and navigation lifecycle

OS deep-link ingress is an app-level input, not a Feature-owned navigation shortcut.

Cold and warm delivery use the same typed parser. Navigation occurs only after bootstrap can resolve the active network and an eligible visible account.

If an app lock blocks entry to Main, one parsed public payment intent may be retained in memory until the user completes the existing unlock flow. It is not persisted to Realm or secure storage, and it never bypasses authentication.

Onboarding/no-account state cannot execute the intent. The product may keep the public intent in memory for the current process, but no account is created, imported or selected automatically because of a deep link.

## Scan, paste and permission boundary

UI placement (2026-12-01): the Request receive form owns QR, Copy and Share; Actions owns the explicit general Scan and Paste request entries. Paste remains payment-only, uses the same typed parser, and does not expose clipboard input through route parameters. Entry and retry require current account/network and foreground route lifetime. Cancel closes the inbound route; a late clipboard result cannot be delivered after retirement.

The Stage 5 scanner is purpose-limited to public Stellar payment input. It does not become the Stage 7 dApp/browser scanner.

Camera permission follows the normal OS request/deny/retry/settings path. Denial leaves the user on a stable scanner state with Close and permission-recovery actions; it never falls back to an unrelated browser or hidden camera access.

The same scanner offers an explicit photo pick. The system photo picker returns one image. Fresnica reads only QR payloads from that image and passes the text through the same scan parser. Cancelling the picker leaves the current scanner state unchanged. A photo with no QR code, or a photo that cannot be decoded, stays on a stable error with retry and imports nothing. The image path and pixel data are not logged or stored. This pick does not request broad photo-library permission and does not replace camera permission recovery.

Paste is explicit user action. Clipboard content is read only after the user chooses Paste/Import from clipboard.

If scan/paste content is a Stellar secret seed, mnemonic, arbitrary URL, plain text or another unsupported URI, S09 does not route it elsewhere. Secret/mnemonic-like content is classified as sensitive and rejected without echoing the full value into UI diagnostics or logs.

After one camera result is accepted for processing, duplicate frame callbacks are ignored until the parser result is handled or the user retries.

Torch state is local scanner UI state and has no bearing on parser semantics.

## Failure and retry behavior

Malformed request input remains editable/retryable at the originating entry surface when possible.

Parser failures return stable product categories rather than raw SDK/platform exceptions.

Share, clipboard, camera and deep-link platform failures do not mutate Account, Balance, Payment, pending submission or default-account state.

An inbound parse/network/asset failure never clears a previously selected account or changes persisted network/default selection.

No failure path writes a pending transaction because S09 does not enter the submission pipeline until the user later completes normal Send review/authorization.

## Localization, formatting and accessibility

All Request, parser, permission, mismatch, unsupported and retry copy enters the three locale dictionaries when its implementation slice lands.

Exact ledger values remain strings. UI formatting must not replace the canonical decimal, asset identity, address or memo used to build/parse the URI.

The Request screen must expose meaningful labels for account, amount toggle/input, asset picker, memo type/value, message, Copy, Share and QR content. The QR itself needs an accessible textual alternative containing the public destination and enabled request fields rather than requiring a screen reader to interpret pixels.

Scanner controls require explicit camera-purpose, torch, photo-pick, paste and close labels/states. Permission-denied recovery and parser errors remain reachable under dynamic font and screen readers. Photo pick stays available when camera permission is denied or blocked.

Full dual-platform TalkBack/VoiceOver focus-order evidence is an aggregate/L4 acceptance item, not a reason to weaken the per-slice accessibility contract.

## Required incremental PR order

After this specification PR, implementation remains split:

1. **Typed Request URI domain:** canonical DTO, SEP-7 pay builder/parser, network resolution and exhaustive validation tests; no UI/platform effects.
2. **Request product surface:** route enablement, Classic-account eligibility, optional amount/asset/memo/message, canonical copy/share/QR projection using injected platform ports.
3. **Paste/scan platform ingress:** clipboard and camera ports, permission/deny/retry states, duplicate-frame guard and the same typed parser.
4. **OS deep-link ingress:** register `web+stellar` handling, cold/warm bootstrap routing, current/default account binding and mismatch/blocked states.
5. **Send prefill integration:** typed intent to existing Send form only; Payment/exact-XDR/sign/submit/recovery remain authoritative and unchanged.
6. **Dual-platform aggregate acceptance:** Request build → copy/share/QR round-trip → scan/paste → deep link → Send prefill, plus network/asset/permission/failure/restart cases.

No implementation PR may add S08 muxed semantics, SEP-7 `tx`, callback/signed-origin verification, Swap/path payment or dApp/browser behavior merely because the shared parser sees those forms.

## Required acceptance

Domain tests must prove at minimum:

- outbound address-only, amount, issued asset, Text/ID/Hash memo, message and Testnet network-passphrase round trips;
- Hash memo wire encoding from canonical lowercase hex → exact 32 bytes → base64 → URI encoding, plus inbound base64 → exact 32 bytes → canonical lowercase hex and rejection of malformed/non-32-byte payloads;
- Public Network omission versus non-Public exact network-passphrase behavior;
- amount boundary behavior in both outbound build and inbound parse: `922337203685.4775807` is accepted, `922337203685.4775808` is rejected, and zero/invalid/over-precision values are rejected;
- asset code/issuer pair integrity and exact identity preservation;
- invalid memo and `MEMO_RETURN` rejection;
- muxed destination rejection under the current S08 boundary;
- callback, signed-origin and SEP-7 `tx` explicit unsupported classification;
- duplicate recognized parameter rejection;
- identical parser output for paste/scan/deep-link carriers;
- category-only/redacted diagnostics for accepted and rejected inbound content, including unknown-parameter SEP-7, malformed SEP-7, arbitrary URL, Stellar secret seed and mnemonic inputs; tests must prove the full raw inbound URI/content and secret-like substrings are never emitted to diagnostics.

Product/native acceptance must prove canonical Copy/Share/QR equivalence, account/network stability, denied-camera recovery, successful scanner/paste round trip and cold/warm deep-link routing without auto-signing.

## Maturity boundary

The behavior-spec PR does not promote S09 above its current unimplemented product maturity.

S09 may reach L3 only after the user-reachable Request surface plus paste/scan/deep-link paths are wired through production ports and accepted on Android and iOS.

L4 additionally requires the aggregate flow to become a repeatable required gate plus trustworthy dynamic-font and platform screen-reader focus-order evidence.

Stage 5 completion does not unblock S08 muxed destinations, SEP-7 transaction signing or Stage 7 dApp authorization; those remain independently tracked capabilities.
