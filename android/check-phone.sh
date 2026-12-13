#!/usr/bin/env bash
set -euo pipefail
export PATH="$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
sudo chmod 666 /dev/kvm
image='system-images;android-30;default;x86_64'
sdkmanager 'emulator' 'platform-tools' "$image"
export ANDROID_AVD_HOME="$RUNNER_TEMP/avds"
mkdir -p "$ANDROID_AVD_HOME"
avdmanager create avd -n test -k "$image" -d pixel -p "$ANDROID_AVD_HOME/test.avd" --force
test -s "$ANDROID_AVD_HOME/test.avd/config.ini"
printf 'avd.ini.encoding=UTF-8\npath=%s/test.avd\ntarget=android-30\n' "$ANDROID_AVD_HOME" > "$ANDROID_AVD_HOME/test.ini"
"$ANDROID_HOME/emulator/emulator" -list-avds
"$ANDROID_HOME/emulator/emulator" -avd test -no-window -no-boot-anim -no-snapshot -no-audio -gpu software -cores 2 -memory 2048 > /tmp/avd-log 2>&1 &
pid=$!
trap 'tail -60 /tmp/avd-log; adb emu kill || true' EXIT
adb start-server
for i in {1..100}; do
  kill -0 "$pid"
  if [[ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" == 1 ]]; then break; fi
  sleep 2
done
adb shell input keyevent 82
adb install -r -g build/outputs/apk/debug/*debug.apk
adb install -r -g build/outputs/apk/androidTest/debug/*.apk
testapp=cn.bedside.companion.trial.test
timeout 150 adb shell am instrument -w "$testapp/android.test.InstrumentationTestRunner" | tee /tmp/test-results
if ! grep -q 'OK (1 test)' /tmp/test-results; then
  adb logcat -d -b crash | tail -80
  exit 1
fi
