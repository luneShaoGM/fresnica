# Fresnica Native Integration Artifacts

This directory is Mobile-owned storage for the pinned Fresnica Native SDK binaries and the one-time generated React Native adapter binaries.

## Pinned integration baseline

```text
React Native              0.87.0
Fresnica Native SDK       0.6.0
Native Binding API        5
Universal SDK API         5
Core Client API           5
RN adapter source         0.6.0
RN adapter source commit  5c396777ef9985c221ae52956852f5ccd787cc3a
React Native module       FresnicaCore
```

The Native SDK and adapter are separate products. The Native SDK remains the published `native-sdk-v0.6.0` preview binary release. Adapter source 0.6.0 is built once inside this application's React Native/native toolchain and the generated binary is then linked by normal app builds.

The pinned adapter revision includes upstream PR #121, which exports the Apple adapter as the shared `FresnicaCore` JavaScript module through `RCT_EXTERN_REMAP_MODULE`. Mobile must not patch the Apple module name locally.

**Package upgrade, not feature enablement.** Final Classic and Soroban envelopes retain the v1 protected-transaction contract. Independent AddressV2 authorization entries use the v2 detached-authorization contract; the paired bridge exports both authentication methods. The shipping composition still requires a fresh wallet passphrase for signatures. Neither SDK method presence nor a manifest turns biometric signing on.

API 5 registration, lookup and signing bind the exact persisted envelope string and the expected public key. Old unbound registrations are not carried forward. Re-enroll in Security with the wallet passphrase. RN reprotection revokes the old key enrollment before returning a new envelope. Mobile still stages the whole batch, verifies each result and atomically replaces persisted envelopes. A failure keeps the old wallet passphrase/envelopes; some enrollments may already have been revoked. Never re-enable them implicitly.

The iOS tag uses biometric-only access control; Android and iOS must never accept the handset PIN for signing. Before enabling either signing domain, verify the actual consumer-built pair on both devices (fresh and old enrollment, rotation success/failure, cancellation, attempt limit/unavailable, no PIN, and the originating request across the native prompt). The 0.6.0 adapter reports explicit OS lockout as `system-auth-locked-out` on both platforms. Cancellation remains `user-cancel`; neither cancellation nor generic failure opens the wallet-passphrase fallback. Do not reinterpret generic failure as permission to retry with the wallet passphrase. App unlock and recovery-material rules remain independent.

## Fresh-clone bootstrap

A fresh clone does not contain the native SDK or generated adapter binaries. Prepare them before the first native build.

### 1. Download the pinned Native SDK release

Use the exact release:

```text
https://github.com/Fresnica/fresnica/releases/tag/native-sdk-v0.6.0
```

Download:

```text
fresnica-native-sdk-0.6.0.aar
FresnicaSDK-0.6.0-apple.zip
SHA256SUMS
```

The current upstream SHA-256 values are:

```text
fresnica-native-sdk-0.6.0.aar
5ed27726cbdbba3836e77c82b1c6e9944db3db79b8b7d9e5f13ac083ec301962

FresnicaSDK-0.6.0-apple.zip
75c99c0c90a063807fe936fff5035ee377e93ea75f38c3ca10dfbff8127595b2
```

The committed `config/native-sdk-integrity.json` is the integrity authority. Release `SHA256SUMS` is supplementary only. After staging run `node scripts/verify-native-sdk.mjs android` or `node scripts/verify-native-sdk.mjs apple`. Both native build entrypoints also run this check on every build. Apple checks every installed framework file and symlink against a manifest derived from the archive with the pinned SHA-256 above, including incremental builds. Missing, changed or extra framework files fail closed.

SDK upgrades must update the archive pin and derive the Apple file manifest from that verified archive in the same reviewed change. Never generate trusted pins from an unverified local installation. For Android, replace the single entry in `androidAdapterSha256ByRevision` with the reviewed source commit and SHA-256 of its clean Release AAR built using the native CI recipe. Verify with `node scripts/verify-native-sdk.mjs android --with-adapter`. The generated manifest may omit the revision. A conflicting revision or an AAR that differs from the repository pin stops the build.

### 2. Stage the Native SDK binaries

Create:

```text
vendor/fresnica/native/
```

Copy the Android AAR to:

```text
vendor/fresnica/native/fresnica-native-sdk-0.6.0.aar
```

Extract `FresnicaSDK-0.6.0-apple.zip`; it contains exactly:

```text
FresnicaSDK.xcframework/
FresnicaSDKFFI.xcframework/
```

Move both into:

```text
vendor/fresnica/native/FresnicaSDK.xcframework/
vendor/fresnica/native/FresnicaSDKFFI.xcframework/
```

Both Apple frameworks are required. `FresnicaSDK.xcframework` depends on the accompanying UniFFI FFI framework.

### 3. Prepare the React Native adapter binaries

Normal application builds consume generated adapter binaries. Expected layout:

```text
vendor/fresnica/adapter/react-native/
  fresnica-rn-adapter.aar
  FresnicaRNAdapter.xcframework/
  adapter-manifest.json
```

The adapter artifacts are generated once from the pinned canonical source revision:

```text
5c396777ef9985c221ae52956852f5ccd787cc3a
```

using this Mobile project's own React Native/native toolchain. Do not reuse adapter outputs from another SDK or React Native version. Use the native CI steps as the reproducible recipe, including Android's two build-only Gradle compatibility fixes. Record the checked-out source commit, Native SDK input hashes and the **generated** platform adapter output hash from that clean build. The published Native SDK does not ship Mobile's generated RN adapters.

This is a native ABI upgrade: fully rebuild/reinstall or upgrade the app with matching native binaries; do not deliver these JS changes alone to an old native build.

The ordinary Gradle and CocoaPods build gates verify the canonical adapter contract, the expected platform filename, and the actual adapter bytes against the generated output manifest, in addition to the installed Native SDK pins. These checks catch stale or mixed files; a locally generated manifest alone is **not** proof of upstream source provenance or physical-device behavior.

Follow the upstream canonical build commands in:

```text
manran/fresnica/docs/platforms/mobile/sdk-usage.md
manran/fresnica/docs/platforms/mobile/framework-adapter.md
manran/fresnica/adapters/react-native/README.md
```

After generation, normal app builds link the stored binaries and must not rebuild Rust/Core, UniFFI, or the adapter automatically.

### 4. Apple CocoaPods bootstrap

Once the two Native SDK XCFrameworks and `FresnicaRNAdapter.xcframework` are present, install/update pods using the repository's normal Apple bootstrap path. `FresnicaNative.podspec` links all three frameworks.

If the adapter still needs to be generated in a fresh environment, follow the upstream adapter bootstrap/build procedure first, then run the normal `bundle exec pod install` path afterward.

## File layout

```text
vendor/fresnica/
  README.md
  FresnicaNative.podspec
  native/
    fresnica-native-sdk-0.6.0.aar
    FresnicaSDK.xcframework/
    FresnicaSDKFFI.xcframework/
  adapter/
    react-native/
      fresnica-rn-adapter.aar
      FresnicaRNAdapter.xcframework/
      adapter-manifest.json
```

Do not place Rust/Core source, UniFFI generation output, or canonical adapter source in the normal Mobile build path.

## Android host dependencies

The raw Native SDK AAR requires:

```text
org.jetbrains.kotlin:kotlin-stdlib:1.9.24
net.java.dev.jna:jna:5.12.1@aar
androidx.annotation:annotation:1.8.2
```

The RN adapter additionally requires host-provided:

```text
com.facebook.react:react-android:0.87.0
androidx.biometric:biometric:1.1.0
androidx.core:core:1.12.0
```

The canonical adapter source does not own Mobile's Gradle, AGP, Kotlin plugin, JDK, repositories, or compileSdk. Adapter source 0.6.0 invokes this project's own `android/gradlew` and builds inside the consumer-owned Android environment.

## Apple linkage

Normal iOS builds link all three generated/pinned frameworks:

```text
FresnicaSDK.xcframework
FresnicaSDKFFI.xcframework
FresnicaRNAdapter.xcframework
```

`FresnicaNative.podspec` is the Mobile-owned CocoaPods bridge for these vendored frameworks. Keep `-ObjC` so the React Native Objective-C registration shim is retained.

## Rebuild rule

Rebuild the RN adapter only when a real compatibility boundary changes: React Native compatibility, Native Binding API, canonical adapter source, or a native toolchain change that actually requires rebuilding it. Realm, screens, navigation, and normal application source changes do not rebuild the adapter.

Normal CI should validate `adapter-manifest.json`; it must not silently rebuild the adapter as part of every application build.
