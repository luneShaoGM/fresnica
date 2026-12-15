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
