#!/usr/bin/env bash
set -euo pipefail

# 固定 Linux x64 命令行套件及其两个分卷的摘要，解压前先校验。
cd "${RUNNER_TEMP:?}"
url=https://github.com/ErBWs/ohos-sdk/releases/download/26.0.1.450/ohos-sdk-linux-amd64.tar.gz
for part in aa ab; do
    curl --fail --location --silent --show-error --retry 3 "$url.$part" -o "sdk.$part"
done
sha256sum --check <<'DIGESTS'
55a490dcdea26ad51a6cc2522bd4ab1bde6bac0bfcea61bf3f010e0368ae3806  sdk.aa
d815f5a154ffe989dc260bf6fdb4a0c26e701a81402a242834f8f3b0fa0a85f0  sdk.ab
DIGESTS
cat sdk.aa sdk.ab | tar -xzf -
rm sdk.aa sdk.ab
cli="$RUNNER_TEMP/command-line-tools"
test -x "$cli/bin/hvigorw"
test -x "$cli/bin/ohpm"
echo "DEVECO_CLI_HOME=$cli" >> "$GITHUB_ENV"
echo "DEVECO_SDK_HOME=$cli/sdk" >> "$GITHUB_ENV"
