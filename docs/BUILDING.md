# Building jmail

`jmail` uses native builds (rather than Expo Go) because direct IMAP and SMTP
connections require raw TCP/TLS sockets (`react-native-tcp-socket`).

There are two CI pipelines:

- **Staging builds (GitHub Actions mirror):** `.github/workflows/staging.yml`
  runs on every push to `staging` and produces both an Android `.apk` and an
  **unsigned** iOS `.ipa` under the rolling `staging` prerelease tag. The
  `staging` tag only exists on the GitHub mirror, not on Forgejo.
- **Release builds (Forgejo Actions):** `.forgejo/workflows/release.yml` runs on
  version tag pushes (`v*`) on self-hosted Forgejo `ubuntu-latest` runners and
  publishes the Android `.apk` with `SHA256SUMS.txt`. Official releases do
  **not** ship an `.ipa` because Apple's App Store terms violates GPLv3 license
  (`GPL-3.0-or-later`). Users who still want to run `jmail` on an iPhone must
  compile, sign, and install it themselves at their own discretion.

## Branch and CI cycle

1. Make changes on a feature branch.
2. Merge the feature branch into `staging`.
3. Pushing to `staging` triggers the GitHub Actions mirror workflow, which runs
   `format:check`, `lint`, and `typecheck`, then builds an Android `.apk` and an
   unsigned iOS `.ipa` for real-device testing.
4. Test the artifacts on physical devices and review the code.
5. Once everything works as expected, merge `staging` into `main`.
6. The next batch of changes gets its own `staging` window and the cycle
   repeats.

Developers with access to a macOS machine or VM can build and test locally to
skip the slow CI cycle (iOS compilation in CI can take around 15–20 minutes).
Even then, submitted patches still follow the `feature branch -> staging ->
real-device testing -> main` path before landing on `main`.

## Installing the unsigned iOS `.ipa` with `sidelight`

The `.ipa` produced by the `staging` workflow is unsigned (`CODE_SIGNING_ALLOWED=NO`).
To sign and install it on a physical iOS device with your Apple Developer account
using `sidelight`:

```sh
sidelight account login # login with a valid apple developer account (free accounts have 7-day provisioning limit)
systemctl status usbmuxd # make sure service is running
idevice_id -l # get your device's UUID
sidelight sign \
  --package /path/to/jmail.ipa \
  --apple-id \
  --register-and-install \
  --udid <device-uuid>
```

Free Apple Developer accounts require re-signing every 7 days.

## Release builds (Android only)

Official releases are tagged with `v*` on Forgejo:

```sh
git tag -s -a v1.0.0 -m "jmail v1.0.0"
git push origin v1.0.0
```

Before tagging a release, make sure:

- `expo.version` in `app.json` and `version` in `package.json` both match the tag
  (without the leading `v`).
- `expo.android.versionCode` in `app.json` is strictly higher than the previous
  release.
- Release signing secrets are configured in Forgejo Actions:
    - `ANDROID_KEYSTORE_BASE64` — base64-encoded PKCS12 release keystore.
    - `ANDROID_KEYSTORE_PASSWORD` — keystore store password.
    - `ANDROID_KEY_ALIAS` — key alias inside the keystore.
    - `ANDROID_KEY_PASSWORD` — optional; defaults to `ANDROID_KEYSTORE_PASSWORD`
      for PKCS12 keystores.

To generate a new PKCS12 release keystore offline (keep it and its passwords
backed up permanently so users can upgrade in place):

```sh
keytool -genkeypair -v \
  -storetype PKCS12 \
  -keystore jmail-release.keystore \
  -alias jmail \
  -keyalg RSA \
  -keysize 4096 \
  -validity 10000
base64 -w0 jmail-release.keystore
```

Official Forgejo release APKs are signed with the following certificate:

- **Valid:** Fri Jan 01 21:46:19 IST 2027 – Tue May 19 21:46:19 IST 2054
- **SHA-256:** `B4:64:06:CE:A2:01:7C:30:58:80:37:96:5E:D7:F5:19:C2:AE:46:FA:97:BF:F3:09:69:82:39:14:18:88:E1:9D`

Verify a downloaded APK against this fingerprint with:

```sh
apksigner verify --print-certs jmail-v1.0.0-android-arm64-v8a.apk
```

`plugins/withAndroidReleasePackaging.js` configures `dependenciesInfo`
(`includeInApk = false`, `includeInBundle = false`) for reproducible APKs and
reads `ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASSWORD`,
`ANDROID_KEY_ALIAS`, and optional `ANDROID_KEY_PASSWORD` when present (falling
back to the template debug config only for local/staging builds where those env
vars are unset).

`.forgejo/workflows/release.yml` verifies the tag matches `app.json` and
`package.json`, extracts the annotated tag message, builds signed per-ABI
Android APKs (`arm64-v8a` and `armeabi-v7a`), verifies each APK contains the
expected ABI and is not debug-signed, generates `SHA256SUMS.txt`, and attaches
them to the Forgejo release. Official releases do **not** ship an iOS `.ipa`
because Apple's App Store terms violates GPLv3. Anyone who still wants to
install `jmail` on an iPhone must compile, sign, and install it at their own
discretion. Unsigned `.ipa` artifacts are only produced on the `staging` testing
track on the GitHub mirror.

## F-Droid and source-build readiness

Android builds compile all Expo modules from source instead of consuming
prebuilt `.aar` archives from `local-maven-repo/`:

- `package.json` sets `expo.autolinking.android.buildFromSource: [".*"]` (scoped
  to Android so iOS CI keeps using prebuilt XCFrameworks).
- CI passes `-Pexpo.core.buildFromSource=true` so `expo-modules-core` builds
  its native libraries from source as well.
- `plugins/withAndroidReleasePackaging.js` sets `dependenciesInfo`
  (`includeInApk = false`, `includeInBundle = false`) to strip Google Play
  dependency metadata for reproducible APKs.
- Notifications use the in-repo `modules/jmail-notifications` module on both
  Android and iOS with zero Firebase Messaging, Play Services, or APNs
  dependencies (`expo-notifications` has been removed).

Remaining items to check during F-Droid packaging review:

- `node_modules/expo-sqlite/android/vec/*/vec.so` are shipped inside
  `expo-sqlite` but are **not** linked unless
  `expo.sqlite.withSQLiteVecExtension=true`; F-Droid's source scanner may still
  require removing them prior to building.
- `react-native-quick-crypto` depends on
  `io.github.ronickg:openssl-static:3.6.2-3` from Maven Central (prebuilt static
  OpenSSL linked into `libQuickCrypto.so`); verify provenance or build OpenSSL
  from source if required for F-Droid inclusion.
- Full byte-for-byte reproducibility verification (`diffoscope` /
  `apksigcopier` across two clean builds) has not been run yet.

## Local checks and prerequisites

To run repository checks locally:

```sh
npm ci
npm run format:check
npm run lint
npm run typecheck
```

Native builds in CI use the following toolchain versions (from
`node_modules/react-native/gradle/libs.versions.toml` and the workflows):

- **Node.js:** 22
- **Android:** JDK 17 (Temurin), `platform-tools`, `platforms;android-36`,
  `platforms;android-37.0`, `build-tools;36.0.0`, `build-tools;37.0.0`,
  `cmake;3.22.1`, `ndk;27.1.12297006`
- **iOS (macOS only):** Xcode + CocoaPods

Because `ios/` and `android/` are generated by Continuous Native Generation
(`npx expo prebuild --platform <android|ios> --no-install`), configure native
behavior in `app.json` and Expo config plugins instead of editing generated
native directories by hand.
