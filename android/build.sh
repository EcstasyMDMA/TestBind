#!/usr/bin/env bash
# Build locally with Android SDK API 35 + Build Tools 35.0.0, JDK, zip.
set -euo pipefail
cd "$(dirname "$0")"
: "${ANDROID_HOME:?Point ANDROID_HOME at the Android SDK}"
: "${SIGNING_KEYSTORE:?Point SIGNING_KEYSTORE at your own keystore}"
SIGNING_ALIAS=${SIGNING_ALIAS:-cards}
OUT=${OUT:-cards-to-test-android.apk}
BT="${BUILD_TOOLS_PATH:-$ANDROID_HOME/build-tools/35.0.0}"
PL="${ANDROID_JAR:-$ANDROID_HOME/platforms/android-35/android.jar}"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/classes" "$tmp/dex"
"$BT/aapt2" compile --dir res -o "$tmp/res.zip"
"$BT/aapt2" link -I "$PL" --manifest AndroidManifest.xml -A assets -o "$tmp/unsigned.apk" "$tmp/res.zip"
if [[ -n "${ECJ_JAR:-}" ]]; then
  java -jar "$ECJ_JAR" -source 8 -target 8 -proc:none -classpath "$PL" -d "$tmp/classes" src/app/cardstest/offline/*.java
else
  javac --release 8 -classpath "$PL" -d "$tmp/classes" src/app/cardstest/offline/*.java
fi
(cd "$tmp/classes"; zip -qr "$tmp/classes.jar" .)
"$BT/d8" --min-api 28 --lib "$PL" --output "$tmp/dex" "$tmp/classes.jar"
(cd "$tmp/dex"; zip -q "$tmp/unsigned.apk" classes.dex)
"$BT/zipalign" -f 4 "$tmp/unsigned.apk" "$tmp/aligned.apk"
sign_args=()
if [[ -n "${SIGNING_PASSWORD_FILE:-}" ]]; then sign_args=(--ks-pass "file:$SIGNING_PASSWORD_FILE"); fi
"$BT/apksigner" sign --ks "$SIGNING_KEYSTORE" --ks-key-alias "$SIGNING_ALIAS" "${sign_args[@]}" --out "$OUT" "$tmp/aligned.apk"
"$BT/apksigner" verify --verbose "$OUT"
