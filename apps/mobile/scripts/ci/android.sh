#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/../../android"
tools="${ANDROID_HOME:?}/build-tools/36.0.0"
store="${FAN_ANDROID_KEYSTORE:-${ANDROID_USER_HOME:-$HOME/.android}/debug.keystore}"
test -s "$store" || { echo "缺少 Android 调试密钥库" >&2; exit 1; }
export FAN_ANDROID_KEYSTORE="$store"
# 构建前导出预期证书，避免依赖 Gradle 默认密钥库位置和命令行摘要的显示格式。
work=$(mktemp -d "${RUNNER_TEMP:?}/android.XXXXXXXX")
keytool -exportcert -keystore "$store" -alias androiddebugkey -storepass android -file "$work/expected.der"
./gradlew :app:assembleLan --no-daemon --max-workers=3 --console=plain
apk=app/build/outputs/apk/lan/app-lan.apk
"$tools/apksigner" verify --print-certs-pem "$apk" > "$work/signers.pem"
test "$(grep -c '^-----BEGIN CERTIFICATE-----' "$work/signers.pem")" = 1 || { echo "APK 必须包含一个签名证书" >&2; exit 1; }
openssl x509 -in "$work/signers.pem" -outform DER -out "$work/actual.der"
cmp -s "$work/expected.der" "$work/actual.der" || { echo "APK 签名与指定的调试密钥库不匹配" >&2; exit 1; }
node -e '
  const meta = require("./app/build/outputs/apk/lan/output-metadata.json")
  const {versionName, versionCode} = meta.elements[0]
  if (meta.applicationId !== "top.chiyukiruon.fan" || versionName + "-" + versionCode !== process.env.FAN_VERSION)
    throw Error("APK 包名或版本不匹配")
'
mkdir -p "${RUNNER_TEMP:?}/packages"
cp "$apk" "$RUNNER_TEMP/packages/Fan-${FAN_VERSION:?}-android-lan.apk"
