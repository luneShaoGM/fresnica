# Shared bottom-sheet dismissal (2026-11-20)

- Decision: **Adapt** Fresnica's existing `AppModal` sheet implementation. Existing `BottomSheet` consumers now delegate to the same header/handle drag-dismiss surface rather than maintaining a separate native `Modal` implementation. Phase 0 / Stage 0A applies. This presentation-only change supports S06/S13/S15/S22 and the shared UI kit. Clean-room Fresnica implementation; no donor code copied.
- Scope: Activity filters, Add Asset, asset picker, contacts and recipient surfaces, dApp catalog/URL/connection/sign review sheets use the shared close mechanics without changing each feature's flow or local state. Preserve 88% sheet height, vertical content scrollability, safe-area bottom padding, cancel/reject callbacks, backdrop close, Android Back, and accessibility escape.
- The full 88% sheet shell, drag-handle region, content and bottom safe-area inset use the same semantic `background` color, including dark/custom appearance. Other `AppModal` consumers keep their default `surface` color. The generic drag-handle accessibility label uses the existing three-language dictionaries through `common.dragDownToClose`, not the Actions-specific label.
- A **deliberate downward pull from the visible drag handle** dismisses the sheet; short pulls rebound, and upward/horizontal moves do not dismiss. The 40 dp handle region is outside child scroll surfaces. Home Receive also accepts a downward pull from the title and network header through the same responder, while the address and QR remain in the scroll body. Content-scroll-to-top continuous handoff is **not** claimed for these `BottomSheet` consumers; Home XLM/token details already use the separately validated native `formSheet` pathway (see `s06-asset-sheets.md`).
- The shared header drag uses the installed native gesture handler rooted inside each modal window. Native recognition waits for downward movement; the sheet accepts it only when the window displacement from BEGAN to ACTIVE exceeds 8 dp vertically and is vertically dominant. This avoids rejecting a rapid downward diagonal just because its horizontal displacement also crosses 8 dp. Horizontal-dominant recognition does not move or dismiss the sheet. Accepted movement and dismissal distance are measured in window coordinates from the original BEGAN touch, including movement before native activation. The existing thresholds remain greater than 110 dp, or greater than 16 dp with downward velocity greater than 1200 dp/s. Short or cancelled accepted drags rebound, and a successful dismissal uses the existing close callback. The detector wraps only the handle and optional header.
- Centered dialogs and full-screen transaction/approval routes retain their previous presentation; this does not relax authorization, account/network partitioning, exact-XDR, signing, lifecycle, or recovery rules. In particular, dApp sign dismiss still invokes reject and clears any staged secure input.
- Validation scope: shared-component structure and close forwarding, Activity draft/apply isolation and existing contacts/assets/dApp tests, TypeScript, lint/style, architecture, locale and provenance. Automated tests cannot establish native touch behavior in Android/iOS product flows. Native handle swipe, scroll collision, short drag, close/backdrop/Back, accessibility/dynamic-font and wallet authorization rejection paths remain separate product acceptance.

### Home presentation-only sheets: Android exit (2026-12-09)

For Select account, Asset options and the asset-category picker, a user close
(×, backdrop, Android Back or accepted handle drag) slides the measured panel
down and fades the backdrop for 180 ms before forwarding close once. A short
drag still rebounds. With reduced motion, or before the preference or layout
is known, close is immediate. Selection, navigation, forced hide and unmount
do not wait for an animation. A busy or hidden sheet cannot dispatch a stale
close. iOS keeps its native slide and onDismiss handoff. Do not opt sheets
whose close rejects an authorization or cancels a pending operation into a
delayed presentation-only close.

### Shared business sheet presentation owner (2026-12-29)

Decision: **Adapt** the existing sheet implementation and Xaman's separation of presentation readiness, modal/overlay ownership and animated content (no donor code or dependencies). The lifecycle and shared geometry follow-up are independently portable to the merged #363 and Activity #364 baseline. The scope is presentation ownership, common spacing and navigation semantics, not transaction-detail widgets, account-card redesign, or review/security rules.

- Production business sheets use one `BottomSheet → SheetPresentationMotion → AppModal` route. Actions now uses this same route instead of directly constructing an AppModal sheet. The native RN Modal is transparent and has no native slide/fade animation for this route; it is a window/carrier only. The already-mounted scrim remains stable while the surface stays hidden until **both** native onShow and a positive measured height. The one controller animates the measured panel; no second native slide runs concurrently.
- All shared presentation variants keep their established body and keyboard/scroll models: standard 88%, picker 68% (long selections), compact natural height capped at 88% (short and long scrollable bodies). Handle 40 dp, title, divider and the existing one-owner content inset remain common. The scrim, native safe areas, accessibility dismissal, nested select Back and Android keyboard viewport keep the existing contracts; an entering or closing panel cannot receive body interaction.
- Explicit presentation-only selectors, read-only sheets, Actions and the normal Receive address page run a single 180 ms exit before the user-close callback. Back, backdrop, close control, accessible dismissal and accepted handle drag share that request; short/cancelled movement rebounds. A replacement Actions presentation is generation-bound so an old animation cannot retire the new presentation. URL/entry identity and picker role distinguish reused visible content where needed.
- **Immediate retirement is intentional:** a Review, passphrase, dApp grant/sign, camera/sensitive import, or a multistep Back/close must not leave a pending authorization or sensitive content alive for an exit animation. External visibility retirement/unmount, background, and navigation-related terminal actions also never retain stale UI just to finish a cosmetic animation. The existing close-disabled state gates Back, backdrop, header, footer and drag. Reduced-motion preference uses immediate transitions; unknown preference does not assume motion. Inactive OS dialogs are not treated as actual background. Background/replay invalidates old native completion; no delayed business callback is dispatched into a replaced owner. The real feature/lock owner still controls retirement.
- Home XLM/token details remain an explicit native FormSheet exception. Its 88% detent and visible handle geometry share the same constants while the header spans the full viewport and content retains a separate body inset; the native controller still owns continuous scroll-to-top-to-drag handoff, sticky first-descendant scroll and navigation focus. The prior Android screens/Material detent patch, viewport+1 nested scrolling, iOS controller, issuer popover measurement and route retirement are preserved. Without an isolated device touch/scroll/focus regression, converting this route to an RN Modal would be an unverified behavioral change. Do not claim this native route is using the shared JS motion owner.
- The other raw RN Modal carriers are full-page Swap history, Claimable/Markets/asset operation results and market editor pages, and the generic non-sheet overlay path; existing centered AppModal confirmation dialogs retain centered semantics. OS biometric/camera permission, screenshot and lock mechanisms remain distinct owners. No new modal/navigation framework or duplicate dependencies.
- Native flashing was reported by the user. The two source paths and overlapping animation ownership were confirmed, but a frame-level cause **was not independently reproduced**. No independent emulator was safely available (5554 in use; the other running AVD belongs to NSH). These structural and synthetic lifecycle checks are not real Android/iOS pixel, IME, gesture, or performance acceptance. After integration and explicit consent, verify repeated open/close, short and long content, system Back during entry/drag/keyboard, close and re-open, 2× text, dark/light, secure approval cancel and task-switch privacy on device. Native Asset FormSheet is a separate acceptance row.

### Whole-project follow-up: keyboard, ordinary dialogs and exceptions (2026-12-30)

- On Android only, the common AppModal system Back request for ordinary input sheets first dismisses the keyboard (including a focused input when separate Dialog IME metrics are unavailable), then a nested SelectOverlay, and only then the owning sheet. Header close, backdrop and accepted drag keep the explicit close semantics. Review/passphrase/dApp grant or sign/watch-only, secure capture and native authorization do **not** opt into the keyboard-first delay; context cancellation remains immediate.
- The Recent clear confirmation body uses the same owner dismiss callback as the header. Its destructive action and Claimable detail's action-capable surface retire immediately rather than retaining a potentially usable confirm/prepare closure during cosmetic exit. Claimable details use the common content header and one body inset; eligibility, risk, asset and technical details, and the transaction Review remain unchanged.
- Home/Settings/browser node add and Home node edit reuse the approved Home NetworkNodeEditor body. Existing confirmation, probe, cancellation, eligibility and partition guards remain the feature owner's. Home remains one in-sheet navigation flow; Settings/browser add use a common content sheet. Actual network switch/remove/developer-mode warnings that use AppModal retain their existing centered confirmation semantics.
- Home privacy save-failure notices use the shared AppModal + StateView error presentation, with the original localized failure message and unchanged persisted preference. The Activity standard sheet supplies the one outer bottom inset, not a duplicate ScrollView content inset.
- Whole-source inventory: 32 direct BottomSheet calls before these small follow-up migrations, 7 TransactionReviewSheet, 15 PassphrasePrompt, 6 direct centered AppModal plus the shared owner, and 5 raw full-page route carriers (Swap history, Markets editor/results, Claimable result, Trustline result). The real Assets native FormSheet detent/scroll stays native; the browser toolbar and issuer address are intentionally anchored lightweight overlays, SelectOverlayHost is shared anchored-menu infrastructure, contact deletion confirmation is an inline editor state, and the QR gallery is a full-screen native picker host. Actual Android/iOS system biometrics, permission, share and photo picker are platform-owned exceptions. No ordinary OS error alert is needed for the Home save failure after this follow-up.

### Back and Close are different actions (2026-12-30)

All titled business sheets use the same header controls and full-width divider.
A root sheet has a trailing Close (×). A genuine internal step has a leading
Back arrow that returns to its immediate owner without retiring the sheet and
the trailing Close still retires the entire owner. Android system Back first
dismisses the ordinary input IME, then any Select overlay, then the explicit
step Back when provided; backdrop, drag and the right Close retain the actual
dismiss action. A busy or disabled step Back must not fall through to Close.

- Home network chooser: overview → management → add/edit → Back to management →
  Back to overview. Target-network Review → management → add/edit → Back to
  management → Back to the exact reviewed target node (or an available fallback
  if the node was explicitly removed); no optimistic network activation.
  Close from any step cancels an outstanding probe and retires the whole chooser
  without saving an unsaved node draft. A completed explicit Add/Edit remains
  saved; Close never rolls back an acknowledged persistent operation. The risk
  confirmation keeps its deliberate Cancel/Confirm choices. Browser node add Back
  returns to its chooser while Close closes it; standalone Settings add needs
  only Close and Add. Native permission and actual network session guards remain.
- Receive → create Request and participant identity → contact editor follow the
  same explicit step Back versus full Close. Leaving an editor retires its old
  callbacks; existing save/delete, scan and share safeguards remain.
- Ordinary asset/account recipient/order filters and public request preview
  pickers need only the shared Close control, not a duplicate footer Cancel.
  Keep an explicit completion/Done action for settings and actual Save/Apply
  actions. Ordinary account rename and identity menus no longer repeat their
  header dismiss button.
- Transaction Review is different: the root Close returns to the preserved
  form or rejects an external request; the sensitive authorization step uses
  the same single **leading Back** dismissal (no new competing Close), clearing
  secure input and returning to the original Review, retaining the explicit
  Cancel action. Fingerprint cancellation, retry, busy/expiry/session guards,
  native permissions and external dApp rejection remain unchanged and immediate.
- Centered destructive or risk confirmations, account hide/delete, privacy
  disclosure, clearing dApp Recent, dApp connect/sign authorization, standalone
  passphrase, watch-only conversion and pending mnemonic exit retain a
  deliberate negative/cancel action. Ordinary website entry/approval is a
  separate risk-confirmation lifetime; do not restore a stale proposal.
  Native full-screen pages and system-owned dialogs retain their owners.

Verification: both network entry paths and target-node draft preservation,
ordinary keyboard/Select/step ordering, Close from nested node editors and
late cancelled probes, Receive and contact editor Back versus Close, picker
chrome and sensitive cancellation/explicit rejection. Native device and
motion acceptance are separate.


### Common sheet geometry (2026-12-30)

One header owns horizontal title/controls inset and the full-width divider.
Do not wrap the shared header in a second horizontally padded body. Asset's
native sticky header is the same visual rule, without changing the native
scroll/detent controller or issuer overlay. Ordinary short scroll bodies
shrink to their content and remain scrollable when capped; avoid positive
flex growth that forces unnecessary blank space. Use the theme's medium
(16dp) horizontal inset for body and footer and a single small bottom inset
where the shared shell already supplies spacing. Ordinary Review forms share
reviewContentStyle and reviewFooterStyle; their exact reviewed data,
authorization, sensitive prompt treatment and error controls are unchanged.
Standalone passphrase content uses the compact scroll contract without changing
embedded authorization padding or cancellation. DApp detail, asset selectors and
Home category options retain their own content but not duplicate shell insets.

Integrated Android preview acceptance included node management, ordinary
keyboard Back and nested-selection dismissal. The device's system animation
scales were zero; normal-motion visual smoothness and iOS remain unverified.
The reported intermittent Recent clear vertical jitter was not independently
reproduced, so no speculative height-jitter fix is claimed here. Automated
readiness, cancellation, reentry and geometry checks do not prove pixel-level
absence of device flashing. No actual node changes or transaction submission
are needed to verify those UI paths.
