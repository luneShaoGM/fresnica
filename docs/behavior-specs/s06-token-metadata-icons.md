# S06 Token metadata, safe public icons and bounded icon cache — Phase 2

Status: **implementation candidate**, pending remote exact-HEAD Work Review,
required CI, and native iOS/Android product-flow/security acceptance. No
maturity promotion. Owner: S06 shared asset metadata/icon capability; Activity
(S13), Home, Send and Trustline/Add Asset are display-only consumers. Trace:
LC5 remaining asset metadata consumer; design decision **Adapt**, clean-room
behavior reference `origin/Stellar@stellar-migration`. Never copy donor
sources, artwork, icon bytes or unapproved code.

## Asset identity and data provenance

- Mainnet classic credit assets use a **case-sensitive exact code + full
  issuer** identity with `networkId`. The native XLM mark remains local.
  Different codes, issuers and networks must never share cached metadata.
  Metadata is **display-only** and cannot attest legitimacy, issuer
  reputation, reserve, account permissions, trustline eligibility or balances.
- Keep existing fixed Mainnet curated source priority:
  Lobstr → Soroswap → StellarExpert, through phase-1 `readCachedSource`
  snapshots (12-hour source cache). Prefer cached curated icon candidates for
  icon rendering; eliminate duplicates and reject unsafe URL forms.
- Optional issuer TOML enrichment requires all of: a configured public
  **HTTPS Horizon** endpoint returning the **expected network passphrase**;
  the exact issuer account record with matching `account_id`; a bounded
  syntactically valid public `home_domain` from that record; and a TOML
  `[[CURRENCIES]]` entry with exact code + issuer. Only then use its
  metadata and optional image URL as an additional fallback candidate.
  Existing lightweight CURRENCIES reader recognizes simple named fields;
  more expressive TOML syntax remains outside this candidate until a
  separately verified parser is available. An issuer-provided image is
  still untrusted display media.
- Reuse existing normalized S06 asset structs. Never store account
  addresses, seed/signer references, raw image bytes, XDR, private tokens or
  transaction details with metadata. Mainnet display-only data lives in an
  additive **Realm v11** top-level cache; v10 wallets preserve Accounts,
  PendingSubmission/uncertain recovery, Balance, History, dApp and curated
  source snapshots unchanged.

## Cache behavior

- Verified issuer metadata refresh: **7 days**; issuer Horizon/TOML
  failure or missing matching issuer currency: **24-hour retry cooldown**,
  even when a curated directory provides a valid display fallback. Preserve
  last-good metadata, record `retryAfterUnixMs` separately, and retry
  issuer enrichment once the cooldown expires; only a successful issuer
  response clears the retry flag and starts a new 7-day TTL. Key: JSON exact
  `(networkId,code,issuer)`. Never infer trust from name/icon.
  Old or cancelled refresh must not publish to newer network/session.
- Consent: new remote icons are **OFF by default**, **Mainnet only**, and
  only available if the installed native `SecureAssetFetch` bridge advertises
  both download and cancellation methods. The user-visible toggle explicitly
  warns of requests to external image providers. Consent is session-only,
  resets on AppServices retirement/network change and disables/cancels all
  in-flight requests immediately. Any missing bridge, bad source, invalid
  bytes, decode failure or offline condition displays a local deterministic
  fallback. No remote URL is ever handed to RN `Image`.
- Icon cache stores only valid local `data:image/png|jpeg;base64,...` URIs
  in **memory** (max **24 images**, **10-minute TTL**); candidate failure
  cooldown is **one hour** (max **120 candidates**), with at most **two**
  native concurrent requests and a **16-item JS pending queue**. Opt-out and
  session retirement clear this cache. Realm stores only bounded display
  candidate URLs and metadata, never image bytes or account-derived keys.
- A source/issuer icon is not proof of asset validity. All transaction and
  signing gates continue to use fresh trusted ledger state, exact asset
  identity and the existing authorization/capability pipeline.

## Native bounded transport — separate security proof required

- **Socket-address security (PR #171 P2 fix):** hostname syntax alone
  cannot prevent DNS rebinding or a public-looking domain resolving to a
  private address. The Android Kotlin module now uses an isolated
  `OkHttpClient` whose `PublicAssetDns` reuses the existing dApp tunnel's
  public-address validator; **all** resolved A/AAAA addresses must pass,
  and OkHttp connects to that vetted numeric address list directly.
  Connection proxies, redirects, TLS downgrade and pooling reuse are
  disabled; standard hostname-verified TLS remains required. iOS Swift
  resolves DNS on a separate utility queue, rejects mixed/private/reserved
  replies and passes an already validated **numeric** IPv4/IPv6 endpoint
  directly to `NWConnection`. TLS SNI and certificate trust evaluation use
  the **original hostname**, TLS 1.2+, and HTTP/1.1; the numeric IP is
  never resolved again. Its bounded HTTP parser refuses any non-200
  response before new requests, and accepts only bounded fixed-length,
  close-delimited, or simple chunked responses. No raw RN fetch/XHR/Image
  fallback exists.
- Strict public-IP policies deliberately fail closed on reserved network
  ranges (including loopback, link-local, private, transition and
  documentation prefixes). Some private-RPC/captive/IPv6 translation
  networks may not provide an allowed public display endpoint; a local
  icon fallback is required instead. Public display access never changes
  configured wallet RPC/signing/network authority.
- Both receive data in bounded chunks with maximum **64 KiB image** or
  **512 KiB text**, deadlines and cancellation. Image signature must be
  PNG/JPEG and decoded width/height in **1..512**. Bytes stay in native
  bounded buffers before base64 delivery to JS. Native data-URI is used
  to render; no direct React Native remote image fetch/redirect.
- Native compile and address-boundary evidence: Android
  `:app:compileDebugKotlin` plus `PublicAssetDnsTest` (fake DNS answers,
  actual OkHttp connection-start counter stays zero on private-only DNS),
  iOS `scripts/native/PublicAssetAddressFixture.swift` (synthetic
  private/mixed numeric DNS results produce no `NWConnection` endpoint),
  full iOS Simulator Xcode build, and a separate macOS
  `https://example.com/` TLS/HTTP 200 smoke through the same Swift
  source. These are **native source/connection-policy tests, not device
  acceptance**. Complete security acceptance still requires independent
  device fixture evidence for forbidden redirect target request count,
  rebind behavior, malformed/lying Content-Length, chunk framing,
  oversized/invalid images and cancellation/retry.
  Do **not** call this product-flow accepted until actual native evidence
  is captured.

## Consumer integration and test boundaries

- One `TokenAssetIcon` plus optional Mainnet `PublicIconToggle` is used
  across Home asset rows/details, Add/Manage Asset, Send and Activity single
  asset/money legs. Native XLM and unsupported/unknown identities continue
  to use local decor and existing accessible row semantics. No new image
  information is persisted in History; Activity manual hide/show and
  Claimable quantity evidence remain unchanged.
- Validate JS identity/TTL/candidate fallback, default opt-out/no request,
  no native capability, explicit opt-out/cancel, redirect parameter/source
  allowlisting, bounded queue, invalid native result, corrupt Realm row,
  native app compile/toolchain checks, actual v10→v11 migration and all
  affected product tests. Native full flows and Stage 9 iOS real-device
  System Auth cancel/retry remain separately deferred as planned.
- The next planned **Phase 3** remains a separate one-PR effort for LC5
  dApp detail/icon, Claimable current snapshot and Resolver consumers once
  this PR is independently reviewed and the user elects to merge.

## 2026-11-06 S06 follow-up: Mainnet and Testnet public token icon parity

This is one follow-up PR to the already merged #170/#171/#172; the preceding
Phase 2 Mainnet-only restriction is historical, not the final product policy.

- Mainnet and Testnet both support external token images with explicit,
  session-scoped consent, default OFF. The same toggle is exposed on Home,
  Add Asset, and Activity. No automatic icon/background catalog fetch occurs
  before consent; explicit Add Asset directory browsing is independent. Opt-out or network/AppServices retirement
  cancels pending requests and discards image bytes.
- Mainnet loads the three already-approved curated catalogs on first eligible
  icon use after consent, once per opt-in session. Source snapshots retain
  the existing 12-hour TTL/failure cooldown/offline recovery. Fresh curated
  candidates take precedence over retained issuer metadata, without
  overwriting wallet or trustline authority.
- Testnet has NO approved curated directory. It cannot use Mainnet source
  snapshots or Mainnet token art, even if the same code and issuer happen
  to appear there. Testnet images come exclusively from a verified Testnet
  Horizon root/passphrase, exact issuer account/home_domain, and matching
  issuer TOML currency. An optional issuer DOCUMENTATION.ORG_LOGO from the
  same verified TOML is the last candidate. Unsupported sources display the
  deterministic local fallback. Testnet Add Asset remains manual when no
  curated source is configured.
- Realm v12 already stores networkId as a string; the v11 public metadata
  payload is now validated for either canonical network with exact
  (networkId, case-sensitive code, full issuer) keys. The existing 7-day
  positive/24-hour retry policy remains. No new migration or persisted
  image bytes are introduced.
- Native XLM uses a newly drawn local vector mark, not donor artwork.
  Existing bounded native SecureAssetFetch, no redirect, public IP/TLS,
  image dimensions, limits, and fail-closed requirements are unchanged.
  A decoded Image onError retires that candidate and tries the next.
- No changes to authorization, signer state, exact transaction identity,
  pending/uncertain recovery, claimable balances, or account/network
  selection. JS/Realm tests are not native product-flow acceptance; native
  media privacy/network-failure/focus and Stage 9 System Auth device
  acceptance remain deferred.

### PR #174 follow-up: bursty Testnet icon concurrency

TokenIconPort now gates complete metadata-to-image loads to **two active
assets**, with abortable FIFO waiting for other mounted rows. This reuses
the existing two-active/16-pending native transport limits rather than
enlarging them: local queue pressure must not become a 24-hour negative
issuer result. Opt-out and service retirement cancel waiting operations
before they enter the native pipeline. The issuer's genuine 24-hour
failure cooldown, network partition and default-off consent are unchanged.
A 25-asset deterministic burst test exercises the real metadata resolver
and native JS transport adapter, checks all assets recover as capacity
drains and asserts no retryAfterUnixMs was persisted. Native device
media/security acceptance remains deferred.

## 2026-11-06 follow-up: unknown Token artwork

Stellar uses a fixed unknown-asset image after all Token icon candidates fail.
Fresnica uses the user-approved, individually audited unknown-asset PNGs
from the user's own Stellar project in a locally resized bundle. This is
an explicit one-image-family exception to the prior vector fallback; no
other project asset receives general copy authorization. See
'docs/provenance/user-owned-token-artwork-approval.md'.
Every credit asset without a currently accepted public icon uses the same
neutral mark, including before explicit public-media consent, while awaiting
its verified icon, while offline, or after candidates are exhausted.
Never derive unknown Token artwork from the code, issuer or network.
Successful safe icon candidates still replace the fallback without flicker
or changing network isolation. Native XLM retains its local XLM mark.
This presentation-only change adds no remote requests or persistence.

## 2026-11-09 PR #177 visual correction (overrides older art decisions)

- **Unknown Token fallback:** always use the single owner-approved
  image_unknown_trustline_light artwork. No theme-based alternate,
  code/issuer identicon, colored backing or 80% inset. Local image fills
  the 40dp/16dp logical frame with contain scaling and 1x/2x/3x PNG assets.
- **XLM:** always use the approved local IconXlmSquare (40dp/16dp).
  A native asset image never depends on metadata or remote consent.
- Home, Activity, Add Asset, Manage Asset and issued Asset Details reuse
  the shared TokenAssetIcon; credit asset detail must no longer render
  just the asset code's first letter. S22 account/contact avatars remain
  separate from asset icons.
- **Brand:** the user-approved rocket master supplies the app's native
  launcher icon and local mark shown alongside the Fresnica label in
  Home, Onboarding, Wallet Ready and interrupted-backup recovery.
  iPhone/iPad and Android 5-density/legacy/adaptive resources are bundled.
  Do not replace the product label with legacy FIREFLY lettering or
  modify package IDs, security, recovery, transactions or Splash assets.
- Keep session opt-in for external icons, Mainnet/Testnet source isolation,
  bounded native fetch, cache TTL, fail-closed paths, and no remote reads
  before consent. Artwork never attests issuer authenticity or asset trust.
- Detailed source hashes and owner permission are recorded in
  docs/provenance/user-owned-app-artwork-approval-2026-11-09.md.
  Other imagery needs fresh owner approval. JS/resource compilation is
  not iOS/Android visual product acceptance.

## 2026-11-09 Mainnet public logo recovery after #177

This is a narrow follow-up to the existing public-image opt-in mechanism.
It does not enable public media automatically, change network/issuer
identity, change the fixed light unknown-Token fallback, or change native
SecureAssetFetch's size, TLS, DNS, redirect and memory boundaries.

- The fixed public Soroswap catalog currently includes both Stellar credit
  assets with full classic issuers and Soroban-only contract tokens without
  an issuer. The latter cannot match a classic credit asset and must not
  poison the entire approved catalog. Only for the Soroswap source, a row
  with an exact valid C-address, valid code and **no** issuer or asset
  identity is explicitly classified as unsupported contract-only.
  Such rows are not cached as credit assets or used as icon authority.
- All other rows still require exact valid classic credit identities.
  A malformed/partial issuer row, broken contract-only shape, unexpected
  row or mixed valid and malformed classic assets rejects the *entire*
  source and retains last-good cache; no generic corrupt-record skipping
  or partial-cache replacement is permitted. Existing 12-hour source
  cache, failure cooldown and Testnet isolation remain unchanged.
- A mounted TokenAssetIcon must react to a successful shared icon-cache
  revision from another mounted consumer, even when its own request was
  previously cancelled/superseded. The cache-derived image is display-only;
  other-asset revisions must never restart the icon network download.
  React Native image decode rejection still rotates candidate URLs.
- Existing explicit session consent remains default OFF; without opt-in
  all credit assets deliberately show the approved local unknown-Token
  image. Absence of safe, compatible image candidates also shows it.
  This is not an issuer identity or trust indicator.
- Tests cover the actual Soroswap mixed-source shape, unchanged strict
  malformed-row rejection/last-good recovery, cache update on an already
  mounted icon, and opt-out recovery. Live provider results and native
  device UI acceptance remain separate evidence.

## 2026-11-10 public token image policy: automatic display with persistent privacy opt-out

This owner-approved product policy **supersedes** all earlier S06 rules
requiring an opt-in session toggle for public Token images.

- Public Token logo display is **ON by default** for both Mainnet and
  Testnet when the native SecureAssetFetch capability is available. The app
  fetches icon candidates **only when an active TokenAssetIcon consumer
  requests one**, not as a background account/portfolio scan. If an
  approved candidate is absent or fails safety/format rules, continue to
  use the user-approved local image_unknown_trustline_light graphic.
  Native XLM remains the local IconXlmSquare.
- Do **not** place icon opt-in controls on Home, Activity or Add Asset.
  The single Settings -> Privacy screen exposes "Load public token logos
  automatically" with a persistent wallet-wide ON/OFF preference.
  New installations and legacy preferences that have no such field
  default ON. Explicit OFF is preserved across session restarts and
  Mainnet/Testnet changes, and never silently reset to ON.
- The preference reuses the existing validated NetworkSettings
  preferencesJson Realm record, **without a Realm schema migration**.
  The persistence transaction succeeds before enabling or disabling
  the in-memory TokenIconPort. Failed writes leave the prior setting
  and active transport behavior intact and show an in-page error.
- Switching OFF immediately cancels pending metadata/image downloads
  and clears memory image/failed-candidate caches, so mounted Token
  rows revert to the local default. Inactive or retired sessions
  cannot restart requests; ON allows visible assets to load again.
  The old shared icon-cache update and aborted-request recovery rules
  still apply.
- Settings explains the privacy implication: external image providers
  may observe the client's public IP address, request time, and
  requested Token image/asset URL (which may identify the issuer).
  Image requests do not *attach* the selected wallet/contact address,
  secret key or signer. The Token-image
  preference **does not** grant consent to S22 remote address avatars,
  dApp browser content, or other third-party image categories.
- Preserve strict URL allowlisting and HTTPS, public-address DNS/IP
  checks, no redirects, native image size and dimension limits,
  2-active/16-pending transport queue, metadata validation,
  Mainnet/Testnet partitioning, session close and fail-closed behavior.
  Never infer Token authenticity from an icon.
- Tests cover preference migration and malformed fields, successful
  persistence plus rollback on write failure/background cancellation,
  immediate in-memory icon revocation/re-enable, no eager request
  without an asset consumer, real AppServices restart/persistence
  wiring, removal of redundant page toggles, and Privacy settings
  navigation/disclosure. JS/Realm/CI gates do not certify native
  visual/product-flow acceptance.

## 2026-11-10 PR #180 offline curated-icon recovery (Work P2 follow-up)

- Mainnet curated sources share a **single in-flight** fetch across active
  TokenIconPort consumers. Once the fetch settles (including failures),
  release that Promise and its controller. A newly mounted/active Token
  consumer in the same AppServices session must be allowed to try again.
- CachedAssetCatalog.loadSource remains the **only** authority for its
  30-second failure cooldown, 12-hour successful cache TTL and last-good
  source preservation. TokenIconPort must not permanently memoize a failed
  directory refresh, force a refresh past cooldown, or run a timer/poll.
- Offline bootstrap -> no cached directory/no issuer TOML -> local default
  artwork; a later consumer during cooldown makes no extra network read;
  after network recovery and cooldown, a later consumer obtains the newly
  loaded curated icon without disabling privacy settings or restarting
  AppServices. A fresh catalog prevents redundant network reads.
- A cancelled/old refresh must not clear a newer in-flight refresh after
  privacy OFF/ON or session retirement. No unauthorized background fetch,
  Testnet curated directory, cross-network data, or altered native image
  safety/issuer rules are permitted.
- This is a repository-level regression: live Android/iOS offline-to-online
  product-flow acceptance remains unexecuted and separate.

## 2026-11-11 shared consumer consistency correction

S06/LC5-2, clean-room Adapt of the existing Fresnica contract; no donor code
or artwork changes. Home and S13 Activity (including swap pairs and trustline
subjects) render the same network/code/issuer cache entry through the existing
TokenAssetIcon. A decode rejection invalidates that shared entry for all
consumers; successful cache recovery, including identical image bytes from a
later accepted candidate, restores all active consumers without remounting.
There is no per-view permanent URI blacklist or retained private image copy.
Concurrent requests for the same identity share one load. Cancelling one
consumer leaves it running for others; the last cancellation, opt-out or
service close aborts it. Late cancelled results cannot repopulate the cache.
Existing consent, bounded transport, failure cooldown, cache limits and network
partition rules remain unchanged. Automated tests cover these transitions;
native iOS/Android visual acceptance remains pending.

When a mounted active consumer observes an expired/evicted image on a later
render, the transition to a cache miss starts one shared reload without
requiring remount or a cache-revision change. Cached images start no load;
ordinary metadata/cache notifications do not repeatedly retry an unresolved
or failed miss. Refresh failure retains the local fallback and existing
candidate cooldown. Tests use the actual icon service clock at the 10-minute
TTL boundary for successful and offline refresh; native acceptance is pending.

## 2026-11-24 owner-approved public icon cache and recovery

This narrow S06 / LC5-2 maintenance slice supersedes the earlier memory-only
image cache, ten-minute expiry-to-fallback and all-failures-long-cooldown
rules above. It does not promote product maturity. Decision: **Adapt**;
Fresnica-owned implementation from this contract, no donor code or artwork.
`TokenAssetIcon` remains a display-only consumer of the capability port;
AppServices composes runtime/privacy signals and native storage mechanisms.
The icon component/context join strict architecture enforcement.

- No image proxy or fixed image-domain allowlist is added. Retain native
  public HTTPS, validated/pinned public DNS addresses, certificate hostname
  checks, no redirect/proxy bypass, request deadlines, PNG/JPEG-only decoding,
  64 KiB image and 512 × 512 dimension limits. Arbitrary URLs never reach RN
  Image, a WebView, or signing/transaction authority. Provider requests still
  reveal normal connection information; the existing privacy switch controls
  those requests. A displayed image is never evidence of asset legitimacy.
- First hydrate the exact `(networkId, case-sensitive code, full issuer)`
  binary cache, including while offline. Try the previous successful source
  and already-known candidate URLs before awaiting directory/issuer discovery.
  A successful known candidate becomes visible immediately; optional issuer
  enrichment may finish afterward in the same cancellable shared operation.
- Store only validated public icon bytes plus exact identity, successful
  source URL, freshness timestamp and integrity metadata in the OS private
  cache directory, excluded from backup. Never add image bytes to Realm or
  store the user's account, signer or transaction context. One atomic bounded
  entry per identity; maximum **20 MiB including metadata / 500 entries**, LRU
  eviction. In-memory image working set remains bounded to 24 entries.
- Successful image freshness is **7 days**. Read access updates LRU recency,
  not freshness. A stale accepted image remains visible on offline startup or
  failed refresh. Revalidate on consumer mount/activation and foreground or
  connectivity recovery; no timer, portfolio scan or erase-on-render expiry.
  Ordinary cache notifications do not restart loads, including when more
  identities are mounted than fit in the memory working set.
- Read-time native validation removes truncated, mismatched, oversized or
  otherwise corrupt entries. OS cache purging/storage failure is a cache miss
  and leaves the existing safe online/fallback path usable. Persistence is
  best effort, not a promise that the OS will retain the image indefinitely.
- Download failures retain safe categories only: transient, blocked, invalid,
  cancelled. Transient failures use a short session cooldown (30 seconds),
  cleared on runtime recovery; invalid/blocked candidates retain a one-hour
  cooldown. A failed or empty DNS lookup is retryable, while rejected DNS
  addresses are blocked before connection, including mixed public/private
  answers. Network failure must not write a 24-hour issuer-negative cache.
  Invalid/missing issuer metadata keeps the existing 24-hour policy. Runtime
  recovery can reset the directory's session failure cooldown but must retain
  its successful 12-hour TTL and validation. Diagnostics contain no URL,
  account, issuer, image bytes, raw native errors or credentials.
- Concurrent consumers share one asset load; only the last cancellation
  aborts it. Bound complete online loads to two and retain the existing native
  request queue. Disk reads precede the online slot/readability gate. Existing
  stale bytes are not erased on cancellation or offline/background changes.
- Privacy OFF immediately hides and clears memory, aborts requests and
  revokes native writer leases before clearing all disk entries across both
  network partitions. Late opens/reads/downloads/writes cannot restore them.
  Start with OFF persisted: clear any residual disk cache without networking.
  The persisted opt-out advances the disk cache generation. After re-enable
  or restart, native storage must discard entries from earlier generations
  before issuing a lease. If cleanup still fails, disk access stays closed.
  Ordinary AppServices retirement revokes its lease and cancels requests but
  preserves disk entries for later offline sessions. New sessions keep exact
  network/code/issuer isolation.

Required regression evidence: cached restart/offline use; freshness/stale
refresh; successful-source priority and immediate known-candidate display;
corruption and both LRU caps; exact identity isolation; shared cancellation;
privacy OFF/ON and late native completion races; mounted recovery without
polling or retry storms. JS tests, native cache fixtures, native compile and
actual native product-flow acceptance must be reported separately. Stage 9
iOS device System Auth cancellation/retry remains deferred and unrelated.

## 2026-12-10 Shared native XLM avatar

For the native XLM avatar, the shared wallet frame now uses the
[registered transparent PNG](../provenance/user-owned-app-artwork-approval-2026-11-09.md#2026-11-10-home-xlm-monetary-symbol)
with the theme foreground instead of the previously described square bitmap.
The mark remains entirely local; this does not change token identity, consent,
network lookup or the unknown-token fallback.

## Add Asset viewport and cache

The active Add Asset viewport extends the 2026-11-10 visible-consumer policy
only for the bounded lookahead below. No background portfolio scan is allowed.
When public icons are enabled, visible rows may request their exact icons.
Mounted offscreen rows can read cached images only. After the list reports
its viewport, a single worker may warm up to 32 **following** filtered rows,
not the whole directory or skipped rows. It uses known screened candidates
only, without new issuer metadata lookups, and feeds the existing bounded
native cache. Visible downloads have priority and join any matching transfer.
The display memory limit is 32 entries, replacing the earlier 24-entry limit.
Changing the viewport, search, source, account or network, switching to Manual,
closing the sheet, backgrounding or opting out cancels the old queue.
This affects display bytes only; native limits, consent, asset identity and
trustline authorization do not change.
