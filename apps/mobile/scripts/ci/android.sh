#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/../../android"
tools="${ANDROID_HOME:?}/build-tools/36.0.0"
store="${ANDROID_USER_HOME:-$HOME/.android}/debug.keystore"
test -s "$store" || { echo "缺少 Android 调试密钥库" >&2; exit 1; }
# 使用已有调试签名，避免 Gradle 在新机器上自动生成不兼容的密钥。
./gradlew :app:assembleLan --no-daemon --max-workers=3 --console=plain
apk=app/build/outputs/apk/lan/app-lan.apk
signer=$("$tools/apksigner" verify --print-certs "$apk" | awk '/Signer #1 certificate SHA-256 digest:/ {print $NF}')
expected=$(keytool -exportcert -keystore "$store" -alias androiddebugkey -storepass android | shasum -a 256 | awk '{print $1}')
test "$signer" = "$expected" || { echo "APK 签名与指定的调试密钥库不匹配" >&2; exit 1; }
node -e '
  const meta = require("./app/build/outputs/apk/lan/output-metadata.json")
  const {versionName, versionCode} = meta.elements[0]
  if (meta.applicationId !== "top.chiyukiruon.fan" || versionName + "-" + versionCode !== process.env.FAN_VERSION)
    throw Error("APK 包名或版本不匹配")
'
mkdir -p "${RUNNER_TEMP:?}/packages"
cp "$apk" "$RUNNER_TEMP/packages/Fan-${FAN_VERSION:?}-android-lan.apk"
