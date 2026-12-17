#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/../../ios"
work=$(mktemp -d "${RUNNER_TEMP:?}/ios.XXXXXXXX")
mkdir -p "$work/Payload" "$RUNNER_TEMP/packages"

xcodebuild -workspace Fan.xcworkspace -scheme Fan -configuration Release \
    -destination 'generic/platform=iOS' -derivedDataPath "$work/DerivedData" \
    CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO -quiet build

app="$work/Payload/Fan.app"
ditto "$work/DerivedData/Build/Products/Release-iphoneos/Fan.app" "$app"
test -s "$app/main.jsbundle"
for bundle in "$app" "$app/PlugIns/MealActivity.appex"; do
    version=$(plutil -extract CFBundleShortVersionString raw "$bundle/Info.plist")
    build=$(plutil -extract CFBundleVersion raw "$bundle/Info.plist")
    test "$version-$build" = "${FAN_VERSION:?}"
    test ! -e "$bundle/embedded.mobileprovision"
    if codesign -d "$bundle" 2>/dev/null; then
        echo "预期未签名的应用或扩展，实际已签名：$bundle" >&2
        exit 1
    fi
done

ipa="$RUNNER_TEMP/packages/Fan-$FAN_VERSION-ios-unsigned.ipa"
cd "$work"
zip -qry "$ipa" Payload
unzip -tq "$ipa"
