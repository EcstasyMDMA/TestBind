# Build TestBind from source

The Firefox project reproduces extension version 0.10.47; the Chromium
project reproduces 0.10.48. The Android project corresponds to Android 0.10.47.
Application source is deliberately readable. This repo excludes signing keys,
live OAuth credentials, local test libraries and generated packages.

## Browser extensions

Use Python 3.12. Fetch the pinned third-party assets (each file is checked
against its SHA-256), then package the desired extension:

```sh
python3 tools/restore-assets.py firefox
python3 browser/firefox/build-extension.py --browser firefox --auth-origin https://wondrous-conkies-6ffcee.netlify.app --out dist/TestBind-Firefox-0.10.47.zip

python3 tools/restore-assets.py chromium
python3 browser/chromium/build-extension.py --browser chromium --auth-origin https://wondrous-conkies-6ffcee.netlify.app --out dist/TestBind-Chromium-0.10.48.zip
```

For Firefox development, use a temporary add-on. These local builds are not
Mozilla-signed. For Chromium, extract the ZIP and load the folder unpacked.
The embedded Chromium public key stabilizes the unpacked ID; it is not a
private signing key.

## Android

Use JDK 17, Gradle 8.11.1 and Android SDK Platform 36. Set `ANDROID_HOME`
to the installed SDK location. A debug build does not need signing credentials
or a Google account. The app works locally without Google Drive.

```sh
python3 tools/restore-assets.py android
gradle --no-daemon --project-dir android/google-build :assembleDebug
```

To configure sign-in for your build or sign a release with your own key, see
[Android Google sign-in](android/GOOGLE-SIGN-IN.md). Keep all credentials
outside the repo. A debug signature cannot update a differently signed copy.

## OAuth service and tests

`auth-service/` contains the Netlify OAuth broker and public policy pages.
Configure `TESTBIND_ORIGIN`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and
`TESTBIND_STATE_KEY` in the host, not in this repository. To use your own
service, build the browser package with its HTTPS origin and configure the
Google redirect URI to match. To run the mock tests locally with Node.js:

```sh
node tests/oauth.mjs
node tests/drive-account.mjs
```

See [third-party versions and licenses](DEPENDENCIES.md). Application source
is MIT-licensed; vendor assets keep their own licenses.
