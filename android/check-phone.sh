#!/usr/bin/env bash
set -euo pipefail
export PATH="$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$ANDROID_HOME/cmdline-tools/latest/bin:$PATH"
sudo chmod 666 /dev/kvm
image='system-images;android-30;default;x86_64'
sdkmanager "$image"
echo no | avdmanager create avd -n test -k "$image" --force
emulator -avd test -no-window -no-boot-anim -noaudio -no-snapshot -gpu swiftshader_indirect -cores 2 > /tmp/avd-log 2>&1 &
trap 'adb emu kill || true' EXIT
timeout 180 adb wait-for-device
for i in {1..100}; do
  if [[ "$(adb shell getprop sys.boot_completed | tr -d '\r')" == 1 ]]; then break; fi
  sleep 2
done
adb shell input keyevent 82
adb install -r -g build/outputs/apk/debug/*debug.apk
adb install -r -g build/outputs/apk/androidTest/debug/*.apk
testapp=cn.bedside.companion.trial.test
adb shell am instrument -w "$testapp/android.test.InstrumentationTestRunner" | tee /tmp/test-results
if ! grep -q 'OK (1 test)' /tmp/test-results; then
  adb logcat -d -b crash | tail -80
  exit 1
fi
