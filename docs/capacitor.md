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
npx cap open android   # Build → Generate Signed Bundle (AAB) for Play Store
```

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
