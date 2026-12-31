# S23/S24 设置入口与网络收口

Decision: Adapt, clean-room. Base main `651bf7b9eceff4f004bcebbba9de6e7e224c383e` includes #123/#124/#125/#126. Phase 0 passed; F3 light semantic theme exists, complete themes remain partial. Owner: features/settings; app owns navigation/session composition, Network/Application Security retain existing policy, Native SDK/Core retain credentials/crypto. IDs S04/S23/S24/S25/S26; this slice closes reachable settings/navigation behavior, not all settings product maturity.

## Reference behavior audit before implementation

Reference: Stellar `bd0f4540b2496a57314e4e29bc6fcf8ff691b60f`, Settings/General/GeneralSettingsView, Settings/Advanced/AdvancedSettingsView, Settings/Advanced/Network/NetworkSettingView and Add/AddNetworkView. Read only for the roles below; no source/tests/resources used as implementation templates. Fresnica code is written from this contract using existing components/capabilities.

| Surface/element | Reference action/logic | Fresnica delivery/adaptation |
| --- | --- | --- |
| Settings General row | Opens general preferences, not network settings | Dedicated General route; Language moved into it |
| General language | Select, reflect selection, persist/reopen | Reuse existing locale route/store |
| General appearance/system theme/currency/haptic/system separators/reserve display | Explicit settings/selection and retained values | Preserve named roles with honest unavailable presentation; theme/currency/haptic preference mechanisms remain separate planned work. Do not render fake enabled switches |
| General XRPL advisory/Events-as-dApp controls | Source-specific filtering/legacy tab switch | Exclude XRPL-specific behavior and old tab substitution under existing guide |
| Settings Advanced row/back | Opens advanced settings; push/pop preserves history | Dedicated Advanced route, localized Back |
| Advanced network row | Network list is visible without enabling developer mode | Always reachable child Network route; controller filters network/node eligibility |
| Advanced Developer Mode switch | Warning then non-biometric authentication; persisted mode updates only after success | Controlled switch, warning/continue then fresh App Passphrase through existing controller/Native verification; no optimistic mode or reusable credential |
| Disable mode | Mainnet fallback before commit; non-Main network warns | Retain stricter existing verified built-in Mainnet + explicit confirmation even when already Mainnet; probe/write/busy/pending failure preserves prior state |
| Advanced release/device/log/tool roles | Release information, change log, device ID, session logs; tools require mode | Show roles and unavailable notices where no truthful native metadata/content/export/provider exists; no invented UUID/version; developer-tools role visible only in mode; Realm Viewer remains Exclude |
| Network identity/current node/default status | Current profile, visible networks, endpoints and node state | Runtime profile + current health, built-in/custom list, selected/default marks; never helper Testnet fixture |
| Node test | Public endpoint validation with result/error | Existing expected-passphrase probe, deadline/cancel/Retry-After and localized result |
| Add node | Input/network validation, duplicate/wrong-network handling; optional default choice | Existing add persists without selection; new node exposes separate explicit Use action rather than auto-switch, preserving cancellation/atomicity |
| Select/remove node | Explicit selection/removal, preserve at least one built-in, active fallback | Reuse existing verified select and atomic remove/fallback controller; no new gateway path |
| Network page back / initial legacy setup | Return to Advanced; initial setup must not deadlock | Settings Network shows node controls only and tells user mode belongs to Advanced. Bootstrap Network keeps combined mode/node controls because Advanced is unavailable before initial selection |
| About network information | Runtime identity must be truthful | Show selected production network rather than fixed Testnet text; root footer uses network-neutral branding |

## State and lifecycle

- Advanced and Network consume one NetworkSettings controller; no separate preference/auth state. Snapshot is authoritative across navigation/restart.
- Warning cancel/back/blur and authentication cancel/background clear transient credential, invalidate callbacks and do not persist. Secure uncontrolled input remains ref-only; no credential in React state, navigation, Realm or logs.
- Busy disables duplicate actions; cancellation remains available. Wrong credential/error allows explicit fresh-input retry. Old generation rejects calls/results after committed transition.
- Native setting absence is honest unavailable, never mode on by default. Built-in retained Testnet partition exception and last-account revocation unchanged.
- No wallet/Realm schema, transaction authority, crypto, dApp permissions or Swap economics changes.

## Verification and evidence boundary

Final `npm run check`: 168 suites / 1348 tests passed; lint 0 errors / 31 existing warnings; type, architecture, aliases, provenance and 3×754-key locale checks passed.

Automated coverage: root→General→Language; root→Advanced→Network/back; mode-only/node-only/bootstrap-combined presentation; controlled switch never authenticates on toggle alone; warning/credential cancel and explicit confirmation; disabled/mode-enabled/retained Testnet visibility; node actions use existing controller; localized copy; truthful runtime About network; route inventories. Reuse direct controller/security/retirement regressions from #124.

### Executed Android product paths

Environment: `emulator-5554`, Android arm64 emulator, isolated application ID `com.fresnica.settingsacceptance`. A fresh disposable protected Mainnet signer was imported through the native SDK, with no funding or ledger writes. Existing development application, Metro service and its wallet data were not changed.

| Actual UI path | Observed result |
| --- | --- |
| Home → Settings → General → Language → Back → General → Back → Settings → Advanced | Correct dedicated pages and navigation history; General no longer opens Network |
| Advanced → Developer Mode switch → Cancel | Warning shown; switch remains off, no mode persisted |
| Switch → Continue → wrong App Passphrase → Confirm | Failure shown; switch remains off; secure input cleared and retry available |
| Fresh correct fixture App Passphrase → Confirm | Native verification succeeds; mode enabled and developer-tools unavailable role becomes visible |
| Restart → Settings → Advanced | Enabled mode retained |
| Advanced → Network → Mainnet Test node | Current production Mainnet/endpoint shown; live Connected and explicit Last test: reachable |
| Use Testnet built-in → Confirm → Settings → Advanced → Network | Immutable session rebuild reaches empty Testnet account partition; Testnet identity/endpoint and Connected shown; Mainnet signer not reused |
| Back to Advanced → mode off → Confirm | Verified built-in Mainnet fallback succeeds; original Mainnet account returns |
| Restart after final bundle update → Settings → Advanced | Mainnet retained, mode off; footer reads Fresnica · Stellar instead of a fixed Testnet claim |

Final layout APK SHA-256: `76966bee368b0f6d0be46ad438f5d1e368ddf1509f55de435a2d9718cf57e100`. The native authentication/network paths were run on the preceding same-branch bundle (`7b0320089d63d61a3c4498a5baa4f6b7353628e810a126161c96e62ed42d095b`); final bundle adds only network-neutral footer and layout padding.

Build/evidence limits: this is an isolated debug acceptance variant with bundled JS and dev support disabled to avoid connecting to the concurrently running dApp Metro server. Temporary Gradle init changes application ID/bundling; temporary `MainApplication.kt` change is restored exactly to HEAD after building. Android source has no tracked diff. Dependencies are shared with the existing local install; fixed ignored SDK artifacts are verified against their manifest. This establishes actual native paths in that acceptance configuration, not an unmodified production/release build or real-device acceptance. The final layout-only padding adjustment is separately rebuilt and visually checked; the authentication/switch paths above were exercised in the same branch before that layout adjustment.

Custom-node add/remove/current-node-delete fallback, language selection/persistence (the native path opened and returned from Language only), legacy Testnet variants, negative fallback probe, background/blur/dynamic-font/TalkBack, iOS/simulator/real-device/VoiceOver are NOT accepted by this run. Relevant automated regressions remain evidence only for their own scope. Realm integration was not rerun because storage code/schema were unchanged. General preferences, release/device metadata, logs/tools and generic app-session auth remain incomplete. Stage 9 iOS System Auth cancel/retry remains deferred. No S24 L4 upgrade.

## 2026-10-29 correction contract (before implementation)

User acceptance found an intermittent blank Android surface after Use Testnet; the earlier one-pass native evidence does not close this failure. The emulator retained an empty Fabric tree and MissingViewState/addViewAt errors during network transition. Correct the AppNavigator generation remount and synchronous Realm disposal before old screens unmount; preserve service retirement, partition isolation, loading/error and retry behavior.

Fixed Stellar Network/NodeList/NodeListItem behavior audit: one neutral information banner above grouped network sections, tinted section headers with a color marker and add action, endpoint rows with default radio/selection, status, test and custom-only removal actions. Active connection status belongs beside its node; remove duplicate identity/connection diagnostic blocks from the managed list. Keep Fresnica explicit verified network activation and authenticated mode policy; no donor source/resources copied. Use/select/remove/add and mode warning/auth/disable use an accessible dialog with confirm/cancel and failure inside the dialog, never a form appended below the list. Busy blocks duplicate confirmation; cancel/back/background/blur invalidates work and clears secrets. Full original queue and outstanding native gates remain.

### Correction implementation and verification

The App keeps its React owner identity but removes the native NavigationContainer/stack entirely during loading/error. The next network mounts a new native navigation tree after this loading commit. Services retire SDK/gateway authority, catalog and reads immediately; the App effect keeps an owned-service reference and closes Realm after the old screen tree has unmounted. Headless owners still close immediately. No wallet schema or persisted data migration. Exact-transaction/network partition/recovery policies are unchanged.

Network UI now uses a neutral information banner, tinted network section headers with an add glyph, endpoint/status on the left, test/custom-only-remove/default-radio controls on the right, and current-node read health beside the active endpoint. Public tests remain explicit. Confirmation and credential/error content use AppModal with confirm/cancel; all secret values stay ref-only. Built-in endpoints have no remove action. Fresnica adaptation: explicit network activation is verified before service retirement; an unused network's default node remains distinguishable from the current active network.

Final automated check: 168 suites / 1351 tests passed; lint 0 errors / 31 existing warnings, architecture/provenance/type/locale gates passed. New regressions cover dialog cancel without selecting, immediate gateway retirement with deferred one-time Realm disposal, clearing old deep links while loading, and absence of a native navigator during loading/error.

Android arm64 isolated acceptance configuration is the same as above. After the full loading-tree correction, six consecutive confirmed Mainnet/Testnet transitions passed, with active identity and usable Settings→Advanced→Network navigation verified after every switch. The earlier attempt that only kept the navigation host stable reached four cycles but froze navigation on the fifth; it is NOT a passing run and motivated the full loading-tree correction. Earlier MissingViewState soft warnings and the user's white-screen report remain recorded; these runs do not prove all Fabric warnings or all intermittent device failures impossible. iOS/device/readers and custom-node add/remove/fallback native matrices remain pending.

Final layout-only follow-up APK SHA-256: `bd5274b4ad4d80680f37f067a15197a4bdf76d301fcb709483f992528491c5e4`. On that final layout, two additional confirmed network round trips, cancel preserving the active network, mode disable to Mainnet, warning cancel, fresh correct App Passphrase reauthentication in the modal and restart to Mainnet passed. Node list and selection-dialog screenshots were visually checked. The six-cycle navigation run used `0f8d21e71078ea0580ef863a4bdb4232d560aa84047e38686080560d10dd88f3`; final changes only arrange node actions as glyph/radio controls in the same row. Native source is restored with no tracked Android diff. All results use the isolated test ID/shared dependency setup described above; no production/release, iOS, real-device, readers or complete custom-node matrix acceptance is claimed.

## 2026-10-29 empty-network bottom-tab correction contract (S04/S05/S13/S24)

User acceptance found the bottom bar missing after switching to a network without selectable accounts. MainTabsNavigator returned a bare SettingsStackNavigator for empty/all-hidden partitions. Preserve the normal Home/Activity/Actions/dApps/Settings shell on tab roots, with explicit current-network empty Home/Activity states and a route to that network's account settings. Retain normal nested-page tab hiding. Read-only dApp catalog and settings remain available; Actions cannot dispatch or fabricate an account identity. Adding/unhiding an eligible account returns to the existing selected-account shell. Do not borrow accounts from another partition or loosen signing/selection rules. Reuse StateView, MainTabBar and existing account creation/default selection; no new capability or persistence model.

Empty-network implementation: preserve the four tab roots plus central Actions when no eligible account exists; Settings remains the initial recovery tab. Home/Activity reuse Screen/StateView and identify the current network. Their Accounts action targets existing account settings; dApps keeps its existing read-only catalog. MainTabBar accepts an absent account identity, disables Actions and rejects stale action callbacks rather than passing an empty/fabricated ID. Existing account provisioning/default selection and the selected-account shell are reused when a visible account appears. Nested settings pages still hide the bar normally.

Verification: final `npm run check` 168 suites / 1354 tests passed, lint 0 errors / 31 existing warnings; 3 locale dictionaries share 756 keys. Unit cases cover empty and all-hidden partitions with a visible foreign-network account, all tab roots, current-network empty labels/account-settings actions, return to the normal selected-account shell, and no Actions dispatch despite stale availability flags. Android isolated acceptance passed: switch into an empty Testnet partition, toolbar on Home/Activity/dApps/Settings, disabled Actions, Accounts child hides toolbar and Back restores it, return to Mainnet with its original account, Testnet restart, and return to Mainnet again. Screenshot visually checked. A transient UIAutomator null-tree warning occurred during a transition; subsequent distinct empty-state/disabled-control assertions, fresh screen captures and navigation checks completed. This is not a native app exception or a standalone pass signal.

The native path run used APK `e42c14bfc31f9b19d98e2547e067ffdbd59d70c1c84a8a15f3e6ee6db0727c79`; final follow-up only hoists the empty-tab-bar render callback to a stable function and is checked separately on restart. Existing isolated-build/shared-dependency limits apply. All-hidden partitions and the transition to a visible-account shell have unit coverage; native account creation/unhide was not exercised; iOS, real-device and readers remain unaccepted. No schema, ledger or signing change; no S24 L4 upgrade.

Final stable-callback APK SHA-256 `4a66f5a5126a4824c91e25da0a2036b63169cf1b28a52ca7633799cc5d46c097`: restart confirmed all bottom navigation labels present. Temporary Android entry restored exactly; no tracked native source diff.

## Product closure correction after wallet/network parity feedback

The blank-screen/tab fixes and their passing tests do not settle the Classic wallet continuity model. The user's expected Stellar flow retains a G-address wallet and changes current-network ledger details/activation; Home's switch entry also remains unwired. The implemented empty-target-partition behavior is not final parity acceptance. See the cross-cutting account/network re-audit at the end of `shared-auth-network-session.md` for pinned source evidence, consumer/lifecycle risks and the original task 3 exit matrix. No runtime or storage policy is changed by this documentation audit.


## Classic wallet continuity correction (2026-10-29 candidate)

Main `f8f4c6ae83867f37b5601ba198540cc587694928` and its dApp permission/signing paths are now integrated. The implementation supersedes the older empty-target-Classic-partition assumption above: retained Classic identities have an explicit selected-network AccountContext, with unchanged persisted records/IDs/Signer references and separate chain caches. Home now opens a network chooser and confirmation dialog using the same Network capability. The empty shell remains only for genuinely absent/all-hidden eligible selections. Detailed upstream authority, legacy duplicate policy, selection, deletion/pending protections and validation are in `shared-auth-network-session.md`, **Classic account context implementation**. This is still an unmerged #129 candidate; no L4 promotion or independent approval is implied.


## Home network button affordance correction (2026-10-29)

User verification confirmed the chooser was clickable but its gray background/text looked disabled. The enabled pill now uses the theme action tint/outline, primary text and a dropdown indicator, with a minimum 44-point touch height; muted gray is reserved for unavailable configuration. Callback, mode policy and switch confirmation are unchanged. Typecheck and focused ESLint passed; Home native-state/NetworkSwitchModal regressions passed 2 suites / 11 tests. No new logic-mirroring style test was added. Android isolated assembleDebug passed; APK SHA-256 `2b1ebf1b433877f1feef124498b0cd5a70ab6ba5d2465edd693aca33f1ce7550`. Native source restored. Installed the new isolated APK without clearing data; Home screenshot visually confirms the action-tinted outline/background, dark label and dropdown marker at `/private/tmp/fresnica-network-button-active.png`. The preceding 182-suite full run belongs to the account-context implementation; iOS/accessibility and the existing broader native matrix remain unaccepted.


## Home network panel element parity (2026-10-29, implementation scope)

S04/S24; Phase 0 passed, Adapt/clean-room. Fixed Stellar `bd0f4540b2496a57314e4e29bc6fcf8ff691b60f`, `Overlay/SwitchNetwork`: bottom panel with handle/title; network groups and colored identity/default-endpoint summary/radio; expanded network endpoint section with URL, health, test, custom-only delete and default radio; inline add-endpoint field/button. Implement these element roles from this description, without donor source/style/resource copying. Preserve Fresnica theme, immutable profiles, Developer Mode/custom-HTTPS policy, verified explicit switching and modal confirmation; do not adopt legacy XRPL/Xahau, transport/service or cryptographic behavior.

The panel initially expands the active network. Network activation and node changes require a centered confirmation; cancel returns to the panel, successful switch retires the session as before. Add validates/saves without silently selecting; after success offer Use now / Not now. Active-node deletion retains verified built-in fallback. Show live public-read state only for the active endpoint and manual test status/time separately; untested endpoints are explicitly unknown. Background/blur/unmount invalidates pending UI work.

When Developer Mode is off, the Home panel hides Testnet and still accepts a Mainnet Horizon endpoint through the same add/test/select/remove controls. Testnet custom nodes stay hidden. Deleting a built-in node remains impossible.

Work P2 at `a7ba188ec59f01d88872b8e2d1d2d3644bc98d86`: determine network visibility from policy-allowed endpoints. When a saved default is unavailable in the current mode, use the built-in endpoint consistently in summary, confirmation and selectNode, without rewriting preferences before confirmation. Cover retained Testnet with a historical custom default after disabling mode, as well as normal-mode hiding when retention is absent.


Verification for the panel candidate: `npm run check` passed 182 suites / 1445 tests; 0 lint errors / 31 existing warnings, types/architecture/alias/provenance and 3×812 locale checks passed. The strict presentation scope now includes NetworkSwitchModal. Nine panel tests cover element/action wiring, current/default radios, mode visibility, the exact Work P2 retained-Testnet fallback, confirmation cancel/retry, late-probe cancellation, custom-only delete, inline save/use-now/not-now and wrong-network rejection. Account/schema/Signer/transaction code did not change in this increment, so unaffected Realm/lifecycle tests were not repeated.

Android isolated acceptance (`com.fresnica.settingsacceptance`, `emulator-5554`) used APK SHA-256 `2b4e139534eb0223f4195bb9185808f0934ab858d7622841b3875874b71edb55`: full panel screenshot visually checked, active node/manual test result separated and explicit test returned reachable; inline wrong-network addition refused and retained input/old network; centered confirm opened, cancel returned to full panel unchanged; confirmed Mainnet and Testnet return both preserved original Classic identity; final panel reopened and Close returned Home. Native assertions log: `/private/tmp/fresnica-network-panel-native.log`; screenshots: `/private/tmp/fresnica-network-panel.png`, `/private/tmp/fresnica-network-panel-final.png`. No funding/signing/ledger writes. Existing isolated bundled-JS/no-dev-support/shared-dependency limits apply; temporary native source restored exactly. The emulator displayed its hardware-keyboard toolbar rather than a full soft keyboard, so full soft-keyboard layout is not claimed. Successful custom add/delete/use-now and the retained historical-custom-default P2 are automated evidence, not new native acceptance. iOS/device/readers/dynamic-font/full node matrix remain pending; no L4 promotion. A single native Modal switches between bottom-panel and centered-confirm content, avoiding nested native presentations; existing dialog callers retain the default presentation.

## Home network panel swipe-dismiss (2026-11-04)

S04/S24, Adapt/clean-room against fixed Stellar `Overlay/SwitchNetwork` ActionPanel behavior. Fresnica retains its own AppModal and avoids copying donor gesture code or adding legacy navigation/Interactable. The shared AppModal sheet supports opt-in downward dragging from a dedicated top grab area. A deliberate drag or flick closes via the existing cancel path; shorter drags spring back. Only the network chooser sheet opts in, never its centered confirmation. Endpoint scrolling, RPC entry, node testing and selection do not initiate drag. Network/session guards and cancellation semantics are unchanged.

Automated coverage checks distance/velocity thresholds, sheet/dialog opt-in and existing network behavior. Android/iOS native gesture, keyboard overlap, large text and accessibility remain unverified by these tests. No signer, account, partition or ledger behavior changes.


## Home network chooser: overview, confirmation and node management

S24 / F4-5, Adapt, clean-room against the existing Home and Settings roles. The theme/shell and Settings/Network surfaces already exist; this presentation change does not promote device or accessibility maturity.

- The Home sheet opens with a non-interactive current-network/node card. Separate labeled actions initiate a switch to the eligible network or open node management. Opening either step never changes the network.
- A distinct cross-network review replaces the content of the same bottom sheet, keeping the visual anchor. The current and target network cards, target-node selector, switching effects, and fixed Cancel/Confirm footer clearly distinguish review from overview. Selecting a different target node changes only the draft; selecting Manage nodes retains the draft. The review uses a short transition respecting reduced-motion settings, and restores accessibility focus when navigating back.
- The existing network settings controller retains sole ownership of node probing, session guards, persistence and retirement. Failed verification preserves the draft for retry. Cancel retires an in-flight probe and returns to the previous sheet step without applying a late result; closing/loss of focus cancels the operation.
- Manage nodes has icon actions for Add, Test, Use, Edit and Remove, grouped by eligible network tabs. Tabs only change the managed list. Edit verifies the replacement node and saves it atomically in the existing list position. Home does not edit or delete built-in nodes or a saved default: select another node first for a custom default. Developer Mode and retained Testnet access rules remain unchanged. Settings uses the same compact node identity/default label presentation; in-dApp browser recovery flow is unchanged. Standalone transparent text actions share the confirmation outline via the existing button facades, while explicitly inline quiet actions (e.g. Send Max) remain borderless.
- Automated coverage checks overview and target selection, node CRUD, verification/cancellation, draft-preserving management, and existing browser behavior. Real-device/iOS and full accessibility acceptance remain separate.

## Compact node identity and editor geometry (2026-12-30)

S24 visual Adapt, clean-room; the existing three entry points retain their
original network/session and operation owners. Home and in-browser chooser
share a controller with separate action policies; Settings uses its own
NetworkManagement owner. All three now consume the same presentation-only
NetworkNodeRow. The URL and necessary Default/status labels occupy the flexible
left column; all existing action icons form one right-aligned, non-shrinking
44dp touch-target group. The URL remains complete and wraps rather than hiding
identity or gaining an automatic switch gesture. Home retains selectable URL
text; Settings/browser selection still opens the exact full-URL confirmation.
Rows are content-height with a 52dp minimum. On unusually narrow layouts the
whole action group may wrap together instead of clipping long identity or
shrinking the touch targets; large text can increase the row height. Theme
colors, current-state badge and separators remain semantic, and the last row
has no extra divider. Protected/default node actions, health status, validation,
selection review and cancel are unchanged.

NetworkNodeEditor is already used by Home add/edit, Settings add and browser add.
It now renders the existing network name and Field directly in the sheet's
single body inset, without an extra enclosing card or inner padding. Field
border, full URL, keyboard behavior, Save/Add, errors, Back/Close and existing
cancellation/commit authority are unchanged. This is a geometry-only slice;
native narrow/dynamic-font/dark mode verification remains separate from source
geometry tests and offline network-controller regression.

### Node selector and low-frequency actions (2026-12-30)

The compact shared node row keeps the complete, selectable HTTPS endpoint,
including port and path; tapping its identity never selects a node. An explicit
radio represents the network's saved default selection. Built-in and current
identity remain accessible rather than occupying extra visible lines; manual
checks and live health evidence remain distinct (see Compact node status below). The active node's radio is checked and disabled; selecting an
eligible other node still opens the existing exact endpoint/network review before
any verification/application. When management is opened from a cross-network
draft, no selection control is offered; the existing draft is kept and may only
be applied by confirming the switch review. All entrances show the same concise
health indicator; the existing diagnostics disclose full scope/evidence.

Only Test/Refresh and, where legal operations exist, an ellipsis are right-side
actions. The ellipsis uses the existing SelectPopup/SelectOverlayHost, with
ordinary command buttons, exact endpoint accessibility labels, 44dp trigger,
focus, keyboard/Back/route and background retirement. No separate native modal
or dependency. Menu callbacks require the exact live row scope, currently
available command, current foreground, and unretired generation. Closing without
a command does not select, edit, delete or refresh. Edit and Remove open their
existing editor or explicit confirmation; refresh only tests the node. Home
keeps its selected-default and built-in Edit/Remove protections. Settings and
browser retain their existing explicitly confirmed removal of a custom default
with verified built-in fallback; no new Edit action is exposed there. The
editor keeps the single inset, Field and Save/Add layout from the preceding
slice. Device visuals and large-font actual rendering remain separate from
offline acceptance.

### Compact node status (2026-12-30)

All three management entrances keep only the exact selectable URL and the same
selection/refresh/More controls in the normal row. An ordinary checked radio
means the saved default; built-in protection and active-node identity remain in
accessibility descriptions, not redundant second-line labels. In draft-only
management without a radio the saved default has an inline label. No node is
selected by tapping the URL.

An untested node has no visible health text or glyph. Evidence is represented by
one shape-coded badge on the existing refresh control: verified (check), failed
(warning) or non-healthy live phase (clock). Exact current endpoint live status
and manual checks are distinct, and either failure takes precedence over an
older success. The badge does not change the network or authorize anything.
Refresh still performs the existing manual check. Long press or its accessible
Connection details action opens the existing scoped SelectPopup with phase,
last-test time, failure reason and read-scope disclosure; failure also exposes
Connection details directly in More. Retry of a failed live connection retains
the original monitor policy and is available only in this disclosure. The
popup is retired on scope/lock/route/foreground/busy changes and stale retries
are prevented. The ordinary row has no diagnostic text; no extra hit targets or
native overlays are introduced. Home/default and built-in protections remain
unchanged; Settings/browser still use their original confirmed fallback policy.
