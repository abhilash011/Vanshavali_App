# Vanshavali mobile app

This Expo React Native app contains the first mobile landing experience.

## Run locally

```powershell
npm install
npx expo start
```

## Build an Android APK

Install and authenticate EAS CLI, then run:

```powershell
npm install --global eas-cli
eas login
eas build --platform android --profile preview
```

The `preview` profile in `eas.json` creates an installable APK. The production profile creates an Android App Bundle for Google Play.
