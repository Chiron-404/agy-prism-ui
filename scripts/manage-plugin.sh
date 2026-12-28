#!/usr/bin/env sh
set -eu

# Messages print as an [English] block, then a [中文] block.
say() { printf '[English]\n%s\n[中文]\n%s\n' "$1" "$2"; }

ACTION="${1:-install}"
case "$ACTION" in install|uninstall) ;; *) say "Unknown action: $ACTION" "未知操作：$ACTION" >&2; exit 1 ;; esac
SCRIPT_DIR="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)"
SRC="$(CDPATH= cd -- "$SCRIPT_DIR/../agy-prism-ui" && pwd -P)"
PLUGIN_ROOT="${AGY_PRISM_UI_PLUGINS_DIR:-${AGY_CAPSULE_PLUGINS_DIR:-$HOME/.gemini/config/plugins}}"

if [ "$ACTION" = install ]; then
    test -f "$SRC/plugin.json" || { say 'Source plugin manifest missing' '缺少源插件清单' >&2; exit 1; }
    mkdir -p -- "$PLUGIN_ROOT"
elif [ ! -d "$PLUGIN_ROOT" ]; then
    say 'Agy Prism UI (agy-prism-ui) is not installed. Preferences were kept.' 'Agy Prism UI（agy-prism-ui）未安装，已保留设置。'
    exit 0
fi
PLUGIN_ROOT="$(CDPATH= cd -- "$PLUGIN_ROOT" && pwd -P)"
DST="$PLUGIN_ROOT/agy-prism-ui"
test ! -L "$DST" || { say "Plugin destination is a link; remove the link manually: $DST" "插件目标路径是一个链接，请先手动删除这个链接：$DST" >&2; exit 1; }
test "$DST" != "$SRC" || { say 'Source and destination must differ' '源目录和目标目录不能相同' >&2; exit 1; }

if [ "$ACTION" = uninstall ]; then
    rm -rf -- "$DST"
    say "Removed $DST
Preferences were kept. Reload open Antigravity pages to clear any remaining UI." "已移除 $DST
已保留设置。重新加载已打开的 Antigravity 页面即可清除残留界面。"
    exit 0
fi

TX_ID="$$-$(date +%s 2>/dev/null || printf '0')"
STAGE="$PLUGIN_ROOT/.agy-prism-ui-stage-$TX_ID"
BACKUP="$PLUGIN_ROOT/.agy-prism-ui-backup-$TX_ID"
MARKER="$DST/.update-in-progress"
SWAPPED=0
HAD_EXISTING=0
[ -d "$DST" ] && HAD_EXISTING=1

cleanup() {
    rc=$?
    if [ "$rc" -ne 0 ] && [ "$SWAPPED" -eq 1 ] && [ "$HAD_EXISTING" -eq 1 ] && [ -d "$BACKUP" ]; then
        find "$DST" ! -path "$DST" -prune ! -name '.update-in-progress' -exec rm -rf -- {} + 2>/dev/null || true
        cp -R "$BACKUP/." "$DST/" 2>/dev/null || true
    fi
    rm -f -- "$MARKER" 2>/dev/null || true
    rm -rf -- "$STAGE" "$BACKUP" 2>/dev/null || true
    exit "$rc"
}
trap cleanup 0
trap 'exit 1' 1 2 15

mkdir -p -- "$STAGE"
cp -R "$SRC/." "$STAGE/"
test -f "$STAGE/plugin.json" && test -f "$STAGE/sidecars/agy_prism_ui/server.mjs" || {
    say 'Staged plugin package is incomplete.' '暂存的插件包不完整。' >&2
    exit 1
}

if [ "$HAD_EXISTING" -eq 1 ]; then
    mkdir -p -- "$BACKUP"
    cp -R "$DST/." "$BACKUP/"
    rm -f -- "$BACKUP/.update-in-progress"
else
    mkdir -p -- "$DST"
fi

printf 'Updating Agy Prism UI\n' > "$MARKER"
SWAPPED=1
# Keep the marker present while replacing the installed files, including stale files.
find "$DST" ! -path "$DST" -prune ! -name '.update-in-progress' -exec rm -rf -- {} +
cp -R "$STAGE/." "$DST/"

is_wsl() {
    [ -n "${WSL_DISTRO_NAME:-}" ] && return 0
    [ -r /proc/version ] && grep -qiE 'microsoft|wsl' /proc/version 2>/dev/null
}

say "Installed/updated Agy Prism UI (agy-prism-ui) at $DST
Enable it in Antigravity Plugins on first install. Updates auto-restart a running reload-enabled version." "已安装/更新 Agy Prism UI（agy-prism-ui）到 $DST
首次安装需在 Antigravity 的 Plugins 面板中启用。更新后，支持自动重载的插件会自动重启。"

if is_wsl; then
    NODE_BIN="$(command -v node 2>/dev/null || true)"
    NODE_PLATFORM=""
    NODE_MAJOR=""
    if [ -n "$NODE_BIN" ]; then
        NODE_INFO="$("$NODE_BIN" -p 'process.platform + ":" + process.versions.node.split(".")[0]' 2>/dev/null | tr -d '\r' || true)"
        NODE_PLATFORM="${NODE_INFO%%:*}"
        NODE_MAJOR="${NODE_INFO#*:}"
    fi
    case "$NODE_MAJOR" in
        ""|*[!0-9]*) NODE_MAJOR=0 ;;
    esac
    if [ "$NODE_PLATFORM" != "linux" ] || [ "$NODE_MAJOR" -lt 24 ]; then
        say "WSL notice: Linux Node.js 24+ is required inside WSL to run the sidecar (Windows node.exe cannot be used). Install Linux Node.js 24+ before enabling the plugin in Connect to WSL." "WSL 提示：在 Connect to WSL 模式下运行 Sidecar 需要在 WSL 内安装 Linux 版 Node.js 24+（不能使用 Windows 侧 node.exe）。请先在 WSL 内安装 Node.js 24+ 再启用插件。" >&2
    fi
    say "WSL note: this installs Agy Prism UI for Antigravity Connect to WSL ($DST). For Windows local mode, run install.bat on Windows." "WSL 说明：当前安装用于 Antigravity 的 Connect to WSL 模式（$DST）；Windows 本地模式请仍在 Windows 中运行 install.bat。"
fi
