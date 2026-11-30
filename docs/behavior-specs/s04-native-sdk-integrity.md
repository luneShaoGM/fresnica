# S04 local Native SDK integrity

Phase 0 and 2a/2b foundations retained. S04 release/security engineering; Adapt pinned-artifact verification, clean-room Fresnica implementation (no donor source). SDK/Core cryptography and adapter authority unchanged.

Local Android preBuild and the always-run Xcode app build phase verify actual staged Native SDK files against config/native-sdk-integrity.json. CI consumes the same verifier after staging. Missing, modified, substituted or additional framework files stop the build. The Apple per-file/symlink inventory was derived only after verifying the official 0.4.0 ZIP against the published release asset SHA-256, then pinned in the repository. The 0.4.0 AAR is also pinned to the published asset SHA-256. Adapter revision/manifest checks remain separate.

Validation: Node fixture test rejects mutation, missing/extra files and symlink substitution; real staged Android AAR and Apple framework inventory pass; Xcode project syntax passes. Native build/link and device acceptance are not implied. Independent exact-HEAD Work review required; no maturity promotion.
