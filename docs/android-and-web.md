# Tok Fxe on Android, mobile web, and desktop

Tok Fxe keeps one React application and one backend integration for all supported
surfaces. The Android package is a Capacitor WebView wrapper around the same
production Vite build; it is not a second app with a separate data store.

## Supported surfaces

- Android: installable debug APK produced by the `Build Tokfxe Android APK`
  GitHub Actions workflow.
- Mobile browsers: responsive web application and installable PWA where supported.
- Desktop browsers: the same web application at a wide viewport; the PWA manifest
  does not force portrait orientation.

## Build an Android test APK

1. Open the repository's Actions tab.
2. Select **Build Tokfxe Android APK** and run it with **Run workflow**, or open
   the successful workflow run triggered by a push or pull request.
3. Download the **Tok-Fxe-Android-APK** artifact.
4. Extract `Tok-Fxe-Android-debug.apk` and install it on an Android device.
5. Verify the downloaded APK against `SHA256SUMS.txt` when desired.

The workflow type-checks and builds the web app, packages its `dist` output with
Capacitor, adds camera and microphone permissions for the LiveKit web client,
builds the APK, and checks the package ID and APK alignment.

## Important limitations

- The CI artifact is a **debug APK** for testing, not a Play Store release.
  A production release needs a protected signing key and a separately reviewed
  release workflow.
- Camera, microphone, calls, and live streaming still depend on Android runtime
  permission approval, browser WebView support, network access, and the existing
  backend/LiveKit configuration.
- GitHub Pages hosts only static frontend files. It does not provide Firebase,
  API, wallet, media upload, or live-stream backend services.
- The legacy Kotlin/Compose source under `android/` is not used by this
  Capacitor artifact workflow; the workflow intentionally builds the current
  React application in an isolated temporary directory instead.
