# Interface Flow 1.1: Send pilot

Visual reference: [Interface Flow 1.1](https://pixman022.github.io/fresnica-ui/fresnica-flow-preview-20261130/mobile-demo-1-1.html), panels W24, W25, W28, W30. The HTML is a visual reference, not a source of wallet data or behavior.

| Surface | Adopted presentation | Behavior to retain |
| --- | --- | --- |
| Single form · amount (W24) | Compact asset selector; balance and Max in the amount card | Exact spendable balance; Max availability; direct input in the selected asset and balance recheck. No fiat input in Send; Request and Home valuation are unchanged |
| Single form · recipient (W25) | Recipient before amount, contact and scan actions available immediately, optional Memo collapsed until chosen or required | Existing address, scan, contact and Memo handling; localized labels and 44-point icon controls. Ordinary Send excludes the exact payer address from both lists and blocks it after typing, paste or scan; blank addresses cannot advance and invalid formats are explained inline. The exact SEP-7 payment and review contracts stay unchanged |
| Review (W28) | Centered amount, grouped participants and an expandable details card; one content-sized bottom sheet with a fixed confirm button | Operation, network, issuer, Memo, exact fee in XLM and expiry remain inspectable; full identities on abbreviation collisions; Confirm and send opens existing authorization. Embed the password prompt in the same sheet. Dismiss it to return to review. Dismiss review to invalidate the prepared transaction and retain the public form. Block dismissal while submitting |
| Result (W30) | Centered result header, compact semantic status and themed Done; a separate disclosure card for the submitted hash and ledger | The result title's Back action exits just like Done; existing accepted/uncertain/rejected state; exact original hash and network explorer; complete hash copy uses the shared right-hand control, while uncertainty keeps the hash, copy action and no-resend warning visible |

Shared presentation uses theme tokens, `ReviewAssetSummary`, the packaged icon button through its app facade, and an opt-in `TransactionResult` layout. Other features keep their current result layout. No authentication policy, signer, ledger operation, native SDK pin or navigation stack was replaced. Lucide is the only new dependency.

## Native visual acceptance

- On Android and iOS, ordinary Send accepts only the selected asset amount and shows no fiat-input entry, including for Mainnet XLM with CNY selected in Settings. With a disposable account, verify that `1.2345678 XLM` reaches review unchanged, without signing or submitting. Check the retained Max behavior, and verify that Home valuation and eligible fixed-XLM Request conversion are still available.
- In Send, fit the amount, balance and Max at narrow widths; verify contact/scan focus order and destination/Memo input with the keyboard open.
- Compare Review with default and large text; verify complete address on a known abbreviation collision and the independent authorization prompt. After approving, keep the visible submitting indicator until resolution; confirm duplicate approvals are disabled. Device biometric unlock is not transaction approval; the [separate S04 signing gate](../behavior-specs/s04-authentication-policy.md) still applies.
- Use mocked outcomes for submitted, uncertain and rejected; keep Done above the bottom system area and verify copy/explorer controls. Do not broadcast a real payment for visual acceptance.

## Send picker and theme follow-up

- The app-level appearance provider supplies the Interface Flow 1.1 default light and dark colors to all routes and both component stacks. Selected image themes remain authoritative; individual buttons do not override the shared palette.
- Use the shared Lucide AppIcon with named, individual icon imports. Use the reusable picker presentation for a sliding panel, drag handle, independent Close and Cancel controls, one scrollable body, and Android keyboard avoidance. Validate the interactions on both native platforms before expanding.
- The expanded asset rows show spendable balance only. Keep the exact issuer for search, assistive technology and selection, show full issuers on abbreviation collisions, and keep ineligible rows disabled with their existing reasons. All transaction and auth logic is unchanged.

## Rollout rule for loading feedback

As each UI flow is migrated, reuse the shared spinner for user-triggered refresh, recheck and submission, and the shared skeleton for initial list loading. Keep populated content visible during background polling. This Send delivery does not migrate the reload and balance-recheck indicators that were identified for later UI passes.
