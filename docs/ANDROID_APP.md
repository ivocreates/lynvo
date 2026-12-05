# LYNVO Android app — updates and releases

The Android app (`studio.lynvo.app`) is a **Trusted Web Activity**: a small APK that opens
https://app.lynvo.studio full screen. That decides how updates work.

## What updates by itself (no action needed)

Everything you build in the webapp: pages, features, fixes, design. Every time you run
`npm run deploy:cf`, the next time anyone opens the app they get the new version. No new APK,
no reinstall.

## When a new APK is needed

Only when the **wrapper itself** changes, which is rare:

- app name, icon or colours
- the address it opens, or a new Android requirement (target SDK) from Google
- the version check below (a new APK version you want people to install)

## Option A — Google Play (true automatic updates) · recommended once the team grows

Phones update Play Store apps silently. This is the only way to get fully automatic APK updates.

1. Create a Google Play Console developer account (one-time US$25): https://play.google.com/console
2. Create an app → name **LYNVO**, package **studio.lynvo.app**.
3. Build an Android App Bundle instead of an APK (same project):
   `gradle bundleRelease` in `android/` → `android/app/build/outputs/bundle/release/app-release.aab`
4. Upload it to **Testing → Internal testing** (up to 100 testers, no review wait), add your team's Gmail
   addresses, and share the opt-in link. Move to Production later if clients should find it in the store.
5. **Important:** Play re-signs apps with its own key ("Play App Signing"). Copy the SHA-256 shown under
   **Setup → App signing** and add it as a second entry in `public/.well-known/assetlinks.json`
   (keep the existing fingerprint), then deploy. Without this the app shows a browser address bar.
6. For each new version: raise `APP_VERSION_NAME` / `APP_VERSION_CODE`, build the bundle, upload. Phones update on their own.

## Option B — GitHub releases (current setup) · free

Android does not allow an app installed outside a store to update itself silently, so this is
"one tap" rather than automatic:

- The app checks GitHub for a newer `app-vX.Y.Z` release every time it opens
  (`/api/app-version`) and shows **"LYNVO app X.Y.Z is available — Update"**. Tapping it downloads
  the new APK; Android asks the user to confirm the install. Data and sign-in are kept.
- This check is built into app version **1.0.1 and later** (1.0.0 is treated as 1.0.0, so people on
  1.0.0 will be offered 1.0.1).

### One-time setup so GitHub builds releases for you

GitHub Actions (`.github/workflows/android.yml`) builds and publishes a signed APK whenever you push
a tag like `app-v1.0.1`. It needs the signing key as three repository secrets. Run these once in
PowerShell from `D:\company\webapp` (requires the GitHub CLI, already logged in):

```powershell
$dir = "D:\company\lynvo-android-signing"
$password = ((Get-Content "$dir\PASSWORD.txt" | Select-String "password").ToString() -split ": ")[1].Trim()
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$dir\lynvo-release.jks")) | gh secret set ANDROID_KEYSTORE_BASE64
$password | gh secret set ANDROID_KEYSTORE_PASSWORD
"lynvo" | gh secret set ANDROID_KEY_ALIAS
gh secret list
```

Or add them by hand: GitHub → repo → **Settings → Secrets and variables → Actions → New repository secret**.

| Secret | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | the file `lynvo-release.jks`, base64-encoded |
| `ANDROID_KEYSTORE_PASSWORD` | the password in `PASSWORD.txt` |
| `ANDROID_KEY_ALIAS` | `lynvo` |

### Releasing a new APK version

```powershell
git tag app-v1.0.1
git push origin app-v1.0.1
```

GitHub builds it (about 5 minutes), creates the release with `LYNVO-1.0.1.apk`, and every installed
app shows the update banner the next time it opens. Follow it under the repo's **Actions** tab.

Version numbers: use the next number each time (`1.0.1`, `1.0.2`, `1.1.0`…). The build number
(`versionCode`) comes from the workflow run number, so it always increases.

### Building locally instead (no secrets in GitHub)

Needs the Android SDK and Gradle (both were installed in the Claude scratchpad for 1.0.0; reinstall
if it was cleared — see `android/app/build.gradle` for the environment variables), then:

```powershell
cd android
$env:ANDROID_KEYSTORE_FILE = "D:\company\lynvo-android-signing\lynvo-release.jks"
$env:ANDROID_KEYSTORE_PASSWORD = "<password from PASSWORD.txt>"
$env:APP_VERSION_NAME = "1.0.1"; $env:APP_VERSION_CODE = "2"
gradle assembleRelease
gh release create app-v1.0.1 app\build\outputs\apk\release\app-release.apk#LYNVO-1.0.1.apk --title "LYNVO app 1.0.1"
```

## The signing key — keep it safe

`D:\company\lynvo-android-signing\` holds `lynvo-release.jks` and its password.

- **Back it up** (password manager + an offline copy). If it is lost, phones cannot update to a new
  APK: everyone would have to uninstall and install a new app with a different package name.
- Never commit it to Git (the repo's `.gitignore` blocks `*.jks`).
- Its SHA-256 fingerprint is published in `public/.well-known/assetlinks.json`. If the key ever
  changes, update that file and deploy, or the app will show a browser address bar.

## iPhone

There is no APK for iPhone. Open https://app.lynvo.studio in Safari → Share → **Add to Home Screen**.
It behaves like an app and updates itself with every deploy.

## Checklist

- [ ] Back up `D:\company\lynvo-android-signing\`
- [ ] Add the three GitHub secrets (Option B) — or set up Google Play (Option A)
- [ ] Release `app-v1.0.1` so installed apps get the in-app update check
- [ ] Share the release link with the team: https://github.com/ivocreates/lynvo/releases/latest
