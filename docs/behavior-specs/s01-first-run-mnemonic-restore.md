# S01: First-run mnemonic restore identity review

## Scope

Adapt the reachable Stellar restore flow's derivation choices and public-address
review using Fresnica's own protected account provisioning. This closes audit
A02 on the first-run import surface. Existing-wallet imports, backup verification
for newly generated phrases, and wallet signing and rotation policy are unchanged.

## Input and write boundary

- First-run restore accepts an optional BIP39 mnemonic passphrase (empty by
  default), an index (default 0; integer 0 through 2^31−1), and optional mnemonic
  language (blank delegates detection to the SDK). Do not trim or normalize the
  optional BIP39 passphrase in Mobile. The App Passphrase separately protects
  the restored signing material and retains its existing validation policy.
- Consume and clear the transient native input fields before protection.
  Fresnica's native SDK derives and encrypts the signing material. Within the
  protected provisioning operation, parse its public key and render that exact,
  complete G address. The review's React state and callback receive only the
  public address, not a mnemonic, passphrase, private key, or protected envelope.
- Only explicit confirmation of the current review can persist that SDK result.
  Do not rederive from changed inputs. Check the reviewed presentation lifetime
  and the originally authorized signer inventory immediately before committing.
  Back, background/inactive, route retirement, or changes to the dependency
  scope discard the review and stop this write. The same button cannot
  approve twice. Restarting the entry requires reentering the secret material.
- An incorrect BIP39 passphrase or index can still derive a valid *different*
  address. Review is for comparison with the user's known address, not proof that
  the user entered the original BIP39 passphrase.

## Validation

Host tests exercise first-run input, optional-phrase fidelity including spaces,
nonzero index and language, no repository write before confirmation, persistence
of the same SDK identity and encrypted envelope, duplicate confirmation rejection,
invalid index, back, and foreground retirement even after clicking confirm.
They mock the native signing-material port, so they are not native derivation
or migration evidence. Real-device acceptance should independently verify known
unfunded public test vectors for empty and nonempty BIP39 passphrases at index 0
and a nonzero index on both platforms, then cancel/back and confirm/reopen.
