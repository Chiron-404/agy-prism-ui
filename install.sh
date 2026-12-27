#!/usr/bin/env sh
set -eu
SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)"
sh "$SCRIPT_DIR/scripts/manage-plugin.sh" install
if [ -n "${WSL_DISTRO_NAME:-}" ] || ([ -r /proc/version ] && grep -qiE 'microsoft|wsl' /proc/version 2>/dev/null); then
    printf '[English]\n%s\n[中文]\n%s\n' \
        'Prism Lens in Connect to WSL: start Windows Antigravity with --remote-debugging-port=0 and set networkingMode=mirrored under [wsl2] in %USERPROFILE%\.wslconfig (then run wsl --shutdown).' \
        'Connect to WSL 模式下的底栏透镜（Prism Lens）：需给 Windows 版 Antigravity 启用 --remote-debugging-port=0，并在 Windows 的 %USERPROFILE%\.wslconfig 的 [wsl2] 下配置 networkingMode=mirrored（然后执行 wsl --shutdown 生效）。'
else
    printf '[English]\n%s\n[中文]\n%s\n' \
        'Prism Lens: newer Antigravity versions need --remote-debugging-port=0 at launch, e.g. open -a Antigravity --args --remote-debugging-port=0 (macOS) or antigravity --remote-debugging-port=0 (Linux).' \
        '底栏透镜（Prism Lens）：新版 Antigravity 需要带上 --remote-debugging-port=0 启动，例如 open -a Antigravity --args --remote-debugging-port=0（macOS）或 antigravity --remote-debugging-port=0（Linux）。'
fi
