# Fresnica Native Integration Artifacts

This directory is Mobile-owned storage for the pinned Fresnica Native SDK binaries and the one-time generated React Native adapter binaries.

## Pinned integration baseline

```text
React Native              0.87.0
Fresnica Native SDK       0.4.0
Native Binding API        4
Universal SDK API         5
Core Client API           5
RN adapter source         0.4.0
RN adapter source commit  5a48aa56c0119cf75175f07bc533380e014aa749
React Native module       FresnicaCore
```

The Native SDK and adapter are separate products. The Native SDK remains the published `native-sdk-v0.4.0` binary release. Adapter source 0.4.0 is built once inside this application's React Native/native toolchain and the generated binary is then linked by normal app builds.

The pinned adapter revision includes upstream PR #121, which exports the Apple adapter as the shared `FresnicaCore` JavaScript module through `RCT_EXTERN_REMAP_MODULE`. Mobile must not patch the Apple module name locally.

Both native gates use the canonical manifest verifier for the pinned adapter, including `fresnica-protected-software-transaction-signing-v1`. The contract covers final Classic and Soroban envelopes through `signWithPasscode` and leaves detached authorization to the passcode-only `signSorobanAuthorizationXdrWithPasscode` API under `fresnica-protected-soroban-authorization-signing-v1`. The API takes and returns a complete authorization entry; it does not sign a final transaction.

The 0.4.0 bridge also exposes high-level SEP-53 message signing (`signMessageWithSystemAuth` / `signMessageWithPasscode`) while keeping unlock-key material native-only. Android RN 0.87 adapter generation still carries checkout-only compatibility patches tracked by Fresnica issues #128 and #129; do not promote those build patches into Mobile signing semantics.

Native SDK 0.4.0 retains `verifyProtectedSignerPassphrase`. The pinned React Native adapter exports this as a boolean-only Promise. The native helper verifies the exact protected envelope + App Passphrase + expected signer identity, wipes the derived `WalletUnlockKey`, has no persistent side effects and does not return signer secret material. Mobile still keeps Existing-wallet Create/Import product paths fail closed until their separate behavior/orchestration slices are implemented.

## Fresh-clone bootstrap

A fresh clone does not contain the native SDK or generated adapter binaries. Prepare them before the first native build.

### 1. Download the pinned Native SDK release

Use the exact release:

```text
https://github.com/Fresnica/fresnica/releases/tag/native-sdk-v0.4.0
```

Download:

```text
fresnica-native-sdk-0.4.0.aar
FresnicaSDK-0.4.0-apple.zip
SHA256SUMS
```

The current upstream SHA-256 values are:

```text
fresnica-native-sdk-0.4.0.aar
ca02dc04e906d2f859f159d6e38c97dbec65f67c5906b82a21c77c4dd1d3e165

FresnicaSDK-0.4.0-apple.zip
c4d40b0eaccb5fc0582f0cb00cba784b6291e57d720632d8ae5f03e131b9655f
```

The committed `config/native-sdk-integrity.json` is the integrity authority. Release `SHA256SUMS` is supplementary only. After staging run `node scripts/verify-native-sdk.mjs android` or `node scripts/verify-native-sdk.mjs apple`. Both native build entrypoints also run this check on every build. Apple checks every installed framework file and symlink against a manifest derived from the archive with the pinned SHA-256 above, including incremental builds. Missing, changed or extra framework files fail closed.

SDK upgrades must update the archive pin and derive the Apple file manifest from that verified archive in the same reviewed change. Never generate trusted pins from an unverified local installation. Adapter provenance remains governed by its existing upstream revision/manifest gates.

### 2. Stage the Native SDK binaries

Create:

```text
vendor/fresnica/native/
```

Copy the Android AAR to:

```text
vendor/fresnica/native/fresnica-native-sdk-0.4.0.aar
```

Extract `FresnicaSDK-0.4.0-apple.zip`; it contains exactly:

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
5a48aa56c0119cf75175f07bc533380e014aa749
```

using this Mobile project's own React Native/native toolchain. The earlier adapter build at `c5eae08e84b197d534a05f02ae1a230a1e245f28` recorded Android SHA-256 `22b21406d108f23d65e7c2bd67d960c66561b77dbecf53ed5c28fb97bb190268` and Apple SHA-256 `ba13d945aa76e22e135bd603d0c83d5f619cd73d66749db207c58cf8b41692a2`. Regenerate and re-run the canonical manifest verifier whenever the pinned adapter revision or consumer toolchain changes; do not assume these hashes across a toolchain change.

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
    fresnica-native-sdk-0.4.0.aar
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

The canonical adapter source does not own Mobile's Gradle, AGP, Kotlin plugin, JDK, repositories, or compileSdk. Adapter source 0.4.0 invokes this project's own `android/gradlew` and builds inside the consumer-owned Android environment.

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
