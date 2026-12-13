#!/usr/bin/env bash
set -euo pipefail
umask 077
sdk="$ANDROID_HOME/build-tools/35.0.0"
if [[ ! -x "$sdk/apksigner" ]]; then "$ANDROID_HOME/cmdline-tools/latest/bin/sdkmanager" 'build-tools;35.0.0'; fi
key="$RUNNER_TEMP/bedside.p12"
trap 'rm -f "$key"' EXIT
if [[ -n "${BEDSIDE_ANDROID_TEST_P12:-}" ]]; then
  printf %s "$BEDSIDE_ANDROID_TEST_P12" | base64 -d > "$key"
  export KEY_PASS="$BEDSIDE_ANDROID_TEST_PASSWORD"
else
  # First trial release only. Keep an encrypted recovery copy for the project owner.
  [[ "$(node -p "require('./package.json').version")" == 0.11.0 ]]
  mkdir -p recovery
  KEY_PASS="$(openssl rand -hex 32)"
  export KEY_PASS
  keytool -genkeypair -storetype PKCS12 -alias bedside -keystore "$key" -keyalg RSA -keysize 3072 \
    -storepass:env KEY_PASS -validity 10000 -dname "CN=Bedside Companion Android Trial"
  printf %s "$KEY_PASS" | openssl pkeyutl -encrypt -pubin -inkey android/recovery.pub \
    -pkeyopt rsa_padding_mode:oaep -pkeyopt rsa_oaep_md:sha256 -out recovery/password.enc
  cp "$key" recovery/trial.p12
fi
apk="Bedside-Companion.apk"
"$sdk/apksigner" sign --ks "$key" --ks-pass env:KEY_PASS --out "$apk" unsigned/*.apk
"$sdk/apksigner" verify --verbose --print-certs "$apk"
"$sdk/aapt" dump badging "$apk" | head -n 3 || true
sha256sum "$apk" > "$apk.sha256"
