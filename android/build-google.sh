#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
: "${ANDROID_HOME:?Point ANDROID_HOME at Android SDK Platform 36}"
: "${SIGNING_KEYSTORE:?Use the release signing key for the existing APK}"
: "${SIGNING_PASSWORD_FILE:?Provide the keystore password in a private local file}"
: "${TESTBIND_GOOGLE_WEB_CLIENT_ID:?Configure the public Google OAuth Web client ID}"
command -v gradle >/dev/null || { echo "Install Gradle 8.11.1 and JDK 17+" >&2; exit 1; }
case "$SIGNING_KEYSTORE" in /*) ;; *) SIGNING_KEYSTORE="$PWD/$SIGNING_KEYSTORE";; esac
case "$SIGNING_PASSWORD_FILE" in /*) ;; *) SIGNING_PASSWORD_FILE="$PWD/$SIGNING_PASSWORD_FILE";; esac
export SIGNING_KEYSTORE SIGNING_PASSWORD_FILE
gradle --no-daemon --project-dir google-build :assembleRelease
apk="google-build/build/outputs/apk/release/google-build-release.apk"
if [ ! -f "$apk" ]; then
  apk="$(find google-build/build/outputs/apk/release -maxdepth 1 -name '*-release.apk' ! -name '*-unsigned.apk' -print -quit)"
fi
[[ -n "$apk" && -f "$apk" ]] || { echo "Signed release APK was not produced" >&2; exit 1; }
if [[ -n "${OUT:-}" ]]; then cp "$apk" "$OUT"; else printf '%s\n' "$apk"; fi
