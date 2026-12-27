# Bago Market — Android & iOS apps (Capacitor)

The apps are a native shell that opens the live site
`https://bagomarket.shop`. Every website update appears in
the apps immediately — no store update needed. The no-VPN relay keeps working.

**Publish the website first**, the apps show whatever is published.

## Android APK without installing anything

1. GitHub repo → **Actions** → **Build Android APK** → **Run workflow**.
2. When it finishes, open the run → download **bago-market-debug-apk**.
3. Copy the `.apk` to an Android phone and open it (allow "install unknown apps").

## Android (Android Studio, for Play Store)

```bash
npm install
npx cap add android
npx cap sync android
python3 android-custom/apply.py
npx cap open android   # Build → Generate Signed Bundle (AAB) for Play Store
```

## Native Android microphone and overscroll

Run `python3 android-custom/apply.py` after each sync, before Gradle. It copies the
activity and permission gate, adds RECORD_AUDIO and MODIFY_AUDIO_SETTINGS to the
generated manifest and makes microphone hardware optional. The workflow checks
the packaged debug manifest. Existing APKs without these permissions need a new
build. Keep the signed production build separate until release approval.

Only audio-only requests from the configured HTTPS Bago origin on a Bago page
can trigger the runtime microphone prompt. Camera-only requests and the file
chooser still go through Capacitor. Denial leaves text messaging available.
For isolated device testing, use synthetic accounts and a disposable test host
with a matching test-only origin and shell URL. Do not launch the default shell
against production for integration tests. Check denial, grant, interrupted
requests, stop, preview, cancel, switching threads and keyboard clearance.

`android-custom/MainActivity.java` is tracked source for package `com.bagomarket.app`.
After `BridgeActivity.onCreate` initializes Capacitor, it sets only the bridge's
WebView to `View.OVER_SCROLL_NEVER`. It does not modify parent views, consume touch
events, or change the website's scrolling CSS.

The Android workflow copies this source **after `npx cap sync android` and before
Gradle** on every clean build.
Changes under `android-custom/**` trigger the workflow on `main`. For local builds,
repeat the Python command above after generating/syncing Android, then run
`cd android && ./gradlew assembleDebug --no-daemon`.

An APK build is not device verification. Test top and bottom pulls on Home, empty
Cart, Messages and My Shop, normal vertical scroll, horizontal product swipes and
the floating bottom bar on a physical Android phone. Compare with Chrome at
`https://bagomarket.shop` as the unchanged baseline. No parent change is included;
revisit it only if a phone test supplies evidence of a remaining parent effect.

## iOS (needs a Mac with Xcode, Apple Developer account $99/yr)

```bash
npm install
npx cap add ios
npx cap sync ios
npx cap open ios       # set Team, then Product → Archive → upload
```

## Changing the site address

Edit `server.url` in `capacitor.config.ts` (e.g. your Netlify or custom domain), then `npx cap sync`.

## Icons & splash

Every icon is cut from the approved `public/bago-assets/brand/bago-market-app-icon-1024.png`
(white background, never redrawn): browser favicons and PWA icons in `public/`, Android
launcher icons in `android-res/mipmap-*` (adaptive foreground is transparent over a
`#FFFFFF` background, logo inside the 66dp safe circle), splash in
`android-res/drawable/splash.png`, and iOS/source art in `resources/` and `brand/`.
After changing them, bump the `?v=` value in `src/lib/branding-assets.ts` and
`public/manifest.webmanifest`. Phones show new launcher/splash art only after a rebuilt
APK/AAB is installed; an installed home-screen web app may need to be re-added.

## Google sign-in in the apps (not built yet)

Google refuses sign-in inside an embedded WebView, so the app shows a notice and keeps
email sign-in. To add it: install a native Google Sign-In plugin (Android Credential
Manager / iOS Google Sign-In) that returns a Google **ID token with a nonce**, create
Android (package `com.bagomarket.app` + signing SHA-1) and iOS OAuth clients in Google
Cloud, add those client IDs to the Supabase Google provider, pass the token to the
existing `signInWithIdToken` call, then rebuild and reinstall the APK/AAB. Website-only
updates cannot enable this.
