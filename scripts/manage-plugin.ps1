param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('install', 'uninstall')]
    [string]$Action,
    [string]$PluginsDirectory = (Join-Path $env:USERPROFILE '.gemini\config\plugins'),
    [switch]$SyncWsl,
    [string[]]$WslDistros = @(),
    [string]$WslShareRoot = ''
)

$ErrorActionPreference = 'Stop'
# Messages print as an [English] block, then a [中文] block.
# Keep this file UTF-8 with BOM so Windows PowerShell 5.1 reads the Chinese correctly.
function Format-Bilingual([string[]]$english, [string[]]$chinese) { (@('[English]') + $english + @('[中文]') + $chinese) -join [Environment]::NewLine }
function Say([string[]]$english, [string[]]$chinese) { Write-Host (Format-Bilingual $english $chinese) }

function Set-InstalledSidecarCommand([string]$manifestPath) {
    # Read the host's UTF-8 wrapper as text: cmd.exe can misread non-ASCII paths in it.
    try {
        $wrapper = Get-Content -LiteralPath (Join-Path $env:APPDATA 'Antigravity\bin\agy-node.cmd') -Encoding UTF8 -Raw
    } catch {
        Say 'Could not read agy-node.cmd; keeping the default node command.' '无法读取 agy-node.cmd，保留默认的 node 启动方式。'
        return
    }
    if ($wrapper -notmatch '(?im)^[ \t]*"(?<exe>(?:[a-z]:\\|\\\\)[^"\r\n]*\\Antigravity\.exe)"[ \t]+%\*[ \t]*\r?$') {
        Say 'Could not identify Antigravity.exe in agy-node.cmd; keeping the default node command.' '无法从 agy-node.cmd 识别 Antigravity.exe 路径，保留默认的 node 启动方式。'
        return
    }
    $exe = $Matches.exe
    if ($exe -notmatch '[^\x00-\x7f]') { return }
    if (-not [IO.File]::Exists($exe)) {
        Say "Antigravity.exe not found at $exe; keeping the default node command." "找不到 $exe，保留默认的 node 启动方式。"
        return
    }

    # Direct Electron launches need the SDK loader normally supplied for "node".
    $loader = Join-Path $env:USERPROFILE '.gemini\antigravity\lib\node_modules\sidecar_sdk\register_loader.js'
    if (-not [IO.File]::Exists($loader)) {
        Say "SDK loader not found at $loader; keeping the default node command. Open Antigravity, then run update.bat again." "找不到 SDK 加载器 $loader，保留默认的 node 启动方式。请先打开 Antigravity，再运行 update.bat。"
        return
    }
    $manifest = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
    $manifest.command = $exe
    $manifest.args = @("--import=$(([uri]$loader).AbsoluteUri)") + $manifest.args
    if (-not $manifest.env) { $manifest | Add-Member -NotePropertyName env -NotePropertyValue ([pscustomobject]@{}) }
    $manifest.env | Add-Member -NotePropertyName ELECTRON_RUN_AS_NODE -NotePropertyValue '1' -Force
    [IO.File]::WriteAllText($manifestPath, ($manifest | ConvertTo-Json -Depth 20) + [Environment]::NewLine, [Text.UTF8Encoding]::new($false))
    Say 'Non-ASCII install path: the plugin will use Antigravity directly, without a separate Node installation.' 'Antigravity 安装路径含非 ASCII 字符，插件将直接用 Antigravity 启动，无需另装 Node。'
}

function ConvertFrom-WslDistroListOutput([object[]]$lines) {
    $ignored = @('docker-desktop', 'docker-desktop-data')
    $seen = @{}
    $result = @()
    foreach ($line in @($lines)) {
        if ($null -eq $line) { continue }
        # Use [string][char]0 so Windows PowerShell 5.1 resolves Replace(string, string) instead of Replace(char, char).
        $name = ([string]$line).Replace([string][char]0, '').Trim([char]0xFEFF).Trim()
        if (-not $name) { continue }
        $lower = $name.ToLowerInvariant()
        if ($ignored -contains $lower -or $seen.ContainsKey($lower)) { continue }
        $seen[$lower] = $true
        $result += $name
    }
    return $result
}

function Get-RunningWslDistros {
    if (-not (Get-Command wsl.exe -ErrorAction SilentlyContinue)) { return @() }
    $prevUtf8 = $env:WSL_UTF8
    try {
        $env:WSL_UTF8 = '1'
        $raw = & wsl.exe --list --running --quiet 2>$null
        if ($LASTEXITCODE -ne 0 -or -not $raw) { return @() }
        return @(ConvertFrom-WslDistroListOutput -lines @($raw))
    } catch {
        return @()
    } finally {
        if ($null -eq $prevUtf8) { Remove-Item Env:WSL_UTF8 -ErrorAction SilentlyContinue }
        else { $env:WSL_UTF8 = $prevUtf8 }
    }
}

function Test-PathTreeNoReparsePoints([string]$baseDir, [string[]]$segments) {
    $cur = $baseDir.TrimEnd('\', '/')
    foreach ($seg in $segments) {
        if (-not $seg -or $seg -match '[\\/:*?"<>|]' -or $seg -eq '.' -or $seg -eq '..') { return $false }
        $cur = Join-Path $cur $seg
        try {
            $item = Get-Item -LiteralPath $cur -Force -ErrorAction Stop
            if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { return $false }
        } catch {
            return $false
        }
    }
    return $true
}

function Get-WslInstalledTargetsForDistro([string]$distro, [string]$shareRootOverride) {
    $targets = @()
    if (-not $distro -or $distro -match '[\\/:*?"<>|]' -or $distro -eq '.' -or $distro -eq '..') { return $targets }
    $shareRoots = if ($shareRootOverride) { @($shareRootOverride.TrimEnd('\', '/')) } else { @('\\wsl.localhost', '\\wsl$') }
    $chosenShare = ''
    $distroBase = ''
    foreach ($share in $shareRoots) {
        $candidate = Join-Path $share $distro
        if (Test-Path -LiteralPath $candidate) {
            $chosenShare = $share
            $distroBase = $candidate
            break
        }
    }
    if (-not $distroBase) { return $targets }
    if ($shareRootOverride) {
        if (-not (Test-PathTreeNoReparsePoints -baseDir $chosenShare -segments @($distro))) { return $targets }
    } else {
        try {
            $dItem = Get-Item -LiteralPath $distroBase -Force -ErrorAction Stop
            if ($dItem.Attributes -band [IO.FileAttributes]::ReparsePoint) { return $targets }
        } catch { return $targets }
    }

    $candidateRelTrees = @()
    $homeRoot = Join-Path $distroBase 'home'
    if (Test-Path -LiteralPath $homeRoot) {
        if (Test-PathTreeNoReparsePoints -baseDir $distroBase -segments @('home')) {
            foreach ($u in @(Get-ChildItem -LiteralPath $homeRoot -Directory -ErrorAction SilentlyContinue)) {
                if ($u.Attributes -band [IO.FileAttributes]::ReparsePoint) { continue }
                $candidateRelTrees += ,(@('home', $u.Name))
            }
        }
    }
    $rootUser = Join-Path $distroBase 'root'
    if (Test-Path -LiteralPath $rootUser) {
        if (Test-PathTreeNoReparsePoints -baseDir $distroBase -segments @('root')) {
            $candidateRelTrees += ,(@('root'))
        }
    }

    foreach ($prefixSegs in $candidateRelTrees) {
        $allSegs = @($prefixSegs) + @('.gemini', 'config', 'plugins', 'agy-prism-ui')
        if (-not (Test-PathTreeNoReparsePoints -baseDir $distroBase -segments $allSegs)) { continue }
        $dest = $distroBase
        foreach ($s in $allSegs) { $dest = Join-Path $dest $s }
        if (Test-Path -LiteralPath (Join-Path $dest 'plugin.json')) {
            $targets += [pscustomobject]@{ Distro = $distro; Base = $distroBase; Segments = $allSegs; Path = $dest }
        }
    }
    return $targets
}

function Sync-WslInstallations([string]$syncAction, [string]$sourceDir, [string[]]$requestedDistros, [string]$shareRootOverride) {
    $flatRequested = @()
    foreach ($entry in @($requestedDistros)) {
        if ($null -eq $entry) { continue }
        foreach ($part in (([string]$entry) -split ',')) {
            $trimmed = $part.Trim()
            if ($trimmed) { $flatRequested += $trimmed }
        }
    }
    $targetDistros = @()
    if ($shareRootOverride) {
        $targetDistros = if ($flatRequested.Count -gt 0) { $flatRequested } else {
            @(Get-ChildItem -LiteralPath $shareRootOverride -Directory -ErrorAction SilentlyContinue | ForEach-Object { $_.Name })
        }
    } else {
        $running = @(Get-RunningWslDistros)
        if ($flatRequested.Count -gt 0) {
            $runningLower = @{}
            foreach ($r in $running) { $runningLower[$r.ToLowerInvariant()] = $r }
            foreach ($req in $flatRequested) {
                $key = $req.ToLowerInvariant()
                if ($runningLower.ContainsKey($key)) {
                    $targetDistros += $runningLower[$key]
                } else {
                    Say "WSL distro '$req' is not currently running; skipped without waking it." "WSL 发行版 '$req' 当前未运行，已跳过（不会自动唤醒）。"
                }
            }
        } else {
            $targetDistros = $running
        }
    }

    if ($targetDistros.Count -eq 0) {
        Say 'No running WSL distros detected; skipped WSL sync.' '未检测到运行中的 WSL 发行版，已跳过 WSL 同步。'
        return
    }

    $srcNorm = [IO.Path]::GetFullPath($sourceDir).TrimEnd('\', '/')
    $failed = @()
    $foundAnyTarget = $false
    for ($i = 0; $i -lt $targetDistros.Count; $i++) {
        $distro = $targetDistros[$i]
        try {
            # Revalidate live running membership right before probing subsequent real WSL shares
            # so a distro that stopped mid-sync is never woken by a UNC access.
            if (-not $shareRootOverride -and $i -gt 0) {
                $liveNow = @(Get-RunningWslDistros)
                $stillUp = $false
                foreach ($r in $liveNow) {
                    if ($r.Equals($distro, [StringComparison]::OrdinalIgnoreCase)) { $stillUp = $true; break }
                }
                if (-not $stillUp) { continue }
            }

            $targets = @(Get-WslInstalledTargetsForDistro -distro $distro -shareRootOverride $shareRootOverride)
            foreach ($t in $targets) {
                $foundAnyTarget = $true
                $dest = [IO.Path]::GetFullPath($t.Path).TrimEnd('\', '/')
                $baseNorm = [IO.Path]::GetFullPath($t.Base).TrimEnd('\', '/')
                if ((Split-Path -Leaf $dest) -ne 'agy-prism-ui') { continue }
                if (-not $dest.StartsWith($baseNorm + '\', [StringComparison]::OrdinalIgnoreCase)) { continue }
                if ($dest.Equals($srcNorm, [StringComparison]::OrdinalIgnoreCase) -or $dest.StartsWith($srcNorm + '\', [StringComparison]::OrdinalIgnoreCase) -or $srcNorm.StartsWith($dest + '\', [StringComparison]::OrdinalIgnoreCase)) { continue }
                if (-not (Test-PathTreeNoReparsePoints -baseDir $t.Base -segments $t.Segments)) {
                    throw (Format-Bilingual "Refused to mutate linked path in WSL ($distro): $dest" "拒绝操作 WSL（$distro）中的符号链接路径：$dest")
                }

                if ($syncAction -eq 'uninstall') {
                    Remove-Item -LiteralPath $dest -Recurse -Force
                    Say "Removed Agy Prism UI from WSL ($($t.Distro)): $dest" "已从 WSL（$($t.Distro)）移除 Agy Prism UI：$dest"
                    continue
                }

                $wslMarker = Join-Path $dest '.update-in-progress'
                Set-Content -LiteralPath $wslMarker -Value 'Updating Agy Prism UI' -Encoding ASCII
                try {
                    & robocopy.exe $srcNorm $dest /MIR /XJ /XF .update-in-progress /NFL /NDL /NJH /NJS /NP /R:2 /W:1
                    if ($LASTEXITCODE -ge 8) {
                        throw (Format-Bilingual "WSL plugin copy failed for $($t.Distro) (robocopy exit code $LASTEXITCODE)." "同步 WSL（$($t.Distro)）插件失败（robocopy 退出码 $LASTEXITCODE）。")
                    }
                } finally {
                    Remove-Item -LiteralPath $wslMarker -Force -ErrorAction SilentlyContinue
                }
                Say "Synced Agy Prism UI to WSL ($($t.Distro)): $dest" "已同步更新 Agy Prism UI 到 WSL（$($t.Distro)）：$dest"
            }
        } catch {
            $failed += $distro
            $errMsg = $_.Exception.Message
            Say "Failed to sync WSL ($distro): $errMsg" "同步 WSL（$distro）失败：$errMsg"
        }
    }

    if (-not $foundAnyTarget -and $failed.Count -eq 0) {
        Say 'No existing Agy Prism UI installation found in running WSL distros (run ./install.sh inside WSL for first-time setup).' '运行中的 WSL 发行版里未发现已安装的 Agy Prism UI（首次安装请在 WSL 内运行 ./install.sh）。'
    }
    if ($failed.Count -gt 0) {
        $list = ($failed -join ', ')
        throw (Format-Bilingual "WSL sync failed for: $list (Windows plugin changes were already applied)." "以下 WSL 发行版同步失败：$list（Windows 侧已完成更新）。")
    }
}

$pluginRoot = [IO.Path]::GetFullPath($PluginsDirectory).TrimEnd('\', '/')
$destination = [IO.Path]::GetFullPath((Join-Path $pluginRoot 'agy-prism-ui')).TrimEnd('\', '/')
$source = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\agy-prism-ui')).TrimEnd('\', '/')

# Validate the exact recursive-copy/delete target; never traverse a plugin link or touch the repo source.
if ((Split-Path -Parent $destination) -ne $pluginRoot -or (Split-Path -Leaf $destination) -ne 'agy-prism-ui') {
    throw (Format-Bilingual "Invalid plugin destination: $destination" "插件目标路径无效：$destination")
}
if (
    $destination.Equals($source, [StringComparison]::OrdinalIgnoreCase) -or
    $destination.StartsWith($source + '\', [StringComparison]::OrdinalIgnoreCase) -or
    $source.StartsWith($destination + '\', [StringComparison]::OrdinalIgnoreCase)
) {
    throw (Format-Bilingual 'Source and destination must be different directories.' '源目录和目标目录不能相同。')
}
if ((Test-Path -LiteralPath $destination) -and ((Get-Item -LiteralPath $destination -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw (Format-Bilingual "Plugin destination is a link. Remove the link manually first: $destination" "插件目标路径是一个链接，请先手动删除这个链接：$destination")
}

if ($Action -eq 'uninstall') {
    if (Test-Path -LiteralPath $destination) {
        Remove-Item -LiteralPath $destination -Recurse -Force
        $removedEn = "Removed Agy Prism UI (agy-prism-ui) from $destination"; $removedZh = "已从 $destination 移除 Agy Prism UI（agy-prism-ui）"
    } else {
        $removedEn = "Not installed: $destination"; $removedZh = "未安装：$destination"
    }
    Say @($removedEn, 'Preferences were kept. Reload open Antigravity pages to clear any remaining UI.') @($removedZh, '已保留设置。重新加载已打开的 Antigravity 页面即可清除残留界面。')
    if ($SyncWsl) {
        Sync-WslInstallations -syncAction 'uninstall' -sourceDir $source -requestedDistros $WslDistros -shareRootOverride $WslShareRoot
    }
    exit 0
}

if (-not (Test-Path -LiteralPath (Join-Path $source 'plugin.json'))) {
    throw (Format-Bilingual "Source plugin manifest missing: $source\plugin.json" "缺少源插件清单：$source\plugin.json")
}
if (-not (Test-Path -LiteralPath (Join-Path $source 'sidecars\agy_prism_ui\server.mjs'))) {
    throw (Format-Bilingual "Source sidecar entry missing: $source\sidecars\agy_prism_ui\server.mjs" "缺少源 Sidecar 入口：$source\sidecars\agy_prism_ui\server.mjs")
}
$txId = "$PID-$([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds())-$([Guid]::NewGuid().ToString('N').Substring(0, 8))"
$stageDir = Join-Path $pluginRoot ".agy-prism-ui-stage-$txId"
$backupDir = Join-Path $pluginRoot ".agy-prism-ui-backup-$txId"
New-Item -ItemType Directory -Path $pluginRoot -Force | Out-Null
$hadExisting = Test-Path -LiteralPath $destination
$swapped = $false
$preserveBackup = $false
$marker = Join-Path $destination '.update-in-progress'
$ownsMarker = $false
try {
    New-Item -ItemType Directory -Path $stageDir -Force | Out-Null
    & robocopy.exe $source $stageDir /MIR /XJ /XF .update-in-progress /NFL /NDL /NJH /NJS /NP /R:2 /W:1
    if ($LASTEXITCODE -ge 8) { throw (Format-Bilingual "Plugin staging failed (robocopy exit code $LASTEXITCODE)." "插件暂存复制失败（robocopy 退出码 $LASTEXITCODE）。") }
    if (-not (Test-Path -LiteralPath (Join-Path $stageDir 'plugin.json')) -or -not (Test-Path -LiteralPath (Join-Path $stageDir 'sidecars\agy_prism_ui\server.mjs'))) {
        throw (Format-Bilingual "Staged plugin package is incomplete." "暂存的插件包不完整。")
    }
    Set-InstalledSidecarCommand (Join-Path $stageDir 'sidecars\agy_prism_ui\sidecar.json')

    if ($hadExisting) {
        New-Item -ItemType Directory -Path $backupDir -Force | Out-Null
        & robocopy.exe $destination $backupDir /MIR /XJ /XF .update-in-progress /NFL /NDL /NJH /NJS /NP /R:2 /W:1
        if ($LASTEXITCODE -ge 8) { throw (Format-Bilingual "Existing plugin backup failed (robocopy exit code $LASTEXITCODE)." "备份现有插件失败（robocopy 退出码 $LASTEXITCODE）。") }
    } else {
        New-Item -ItemType Directory -Path $destination -Force | Out-Null
    }

    Set-Content -LiteralPath $marker -Value 'Updating Agy Prism UI' -Encoding ASCII
    $ownsMarker = $true
    $swapped = $true
    & robocopy.exe $stageDir $destination /MIR /XJ /XF .update-in-progress /NFL /NDL /NJH /NJS /NP /R:2 /W:1
    if ($LASTEXITCODE -ge 8) { throw (Format-Bilingual "Plugin copy failed (robocopy exit code $LASTEXITCODE)." "插件复制失败（robocopy 退出码 $LASTEXITCODE）。") }
} catch {
    if ($swapped -and $hadExisting -and (Test-Path -LiteralPath $backupDir)) {
        & robocopy.exe $backupDir $destination /MIR /XJ /XF .update-in-progress /NFL /NDL /NJH /NJS /NP /R:2 /W:1
        if ($LASTEXITCODE -ge 8) { $preserveBackup = $true }
    }
    throw
} finally {
    if ($ownsMarker) { Remove-Item -LiteralPath $marker -Force -ErrorAction SilentlyContinue }
    Remove-Item -LiteralPath $stageDir -Recurse -Force -ErrorAction SilentlyContinue
    if (-not $preserveBackup) { Remove-Item -LiteralPath $backupDir -Recurse -Force -ErrorAction SilentlyContinue }
}
Say @("Installed/updated Agy Prism UI (agy-prism-ui) at $destination", 'Enable it in Antigravity Plugins on first install. Updates auto-restart a running reload-enabled version.') @("已安装/更新 Agy Prism UI（agy-prism-ui）到 $destination", '首次安装需在 Antigravity 的 Plugins 面板中启用。更新后，支持自动重载的插件会自动重启。')
if ($SyncWsl) {
    Sync-WslInstallations -syncAction 'install' -sourceDir $source -requestedDistros $WslDistros -shareRootOverride $WslShareRoot
}
exit 0
