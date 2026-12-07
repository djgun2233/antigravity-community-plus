[CmdletBinding()]
param([string]$BuildDirectory)

$ErrorActionPreference = 'Stop'
$installing = [string]::IsNullOrWhiteSpace($BuildDirectory)
$destination = if ($installing) {
    Join-Path $env:LOCALAPPDATA 'AntigravityCommunityRecovery'
} else {
    $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($BuildDirectory)
}

if ($installing -and (Get-Process CommunityRecovery -ErrorAction SilentlyContinue)) {
    throw '请先关闭「反重力社区版恢复」窗口，再运行安装脚本。'
}
$launcherSource = Join-Path $PSScriptRoot 'Launcher.cs'
$windowSource = Join-Path $PSScriptRoot 'CommunityRecovery.ps1'
$assembly = Join-Path ([IO.Path]::GetTempPath()) ('AntigravityRecovery-' + [Guid]::NewGuid().ToString('N') + '.exe')
try {
    Add-Type -Path $launcherSource -ReferencedAssemblies System.Windows.Forms -OutputAssembly $assembly -OutputType WindowsApplication
    New-Item -Path $destination -ItemType Directory -Force | Out-Null
    $launcher = Join-Path $destination 'CommunityRecovery.exe'
    Copy-Item -LiteralPath $windowSource -Destination (Join-Path $destination 'CommunityRecovery.ps1') -Force
    Copy-Item -LiteralPath $assembly -Destination $launcher -Force
} finally {
    if (Test-Path -LiteralPath $assembly -PathType Leaf) { Remove-Item -LiteralPath $assembly }
}

if ($installing) {
    $desktop = [Environment]::GetFolderPath('Desktop')
    $shortcut = Join-Path $desktop '反重力社区版恢复.lnk'
    $shell = New-Object -ComObject WScript.Shell
    $link = $shell.CreateShortcut($shortcut)
    $link.TargetPath = $launcher
    $link.Arguments = ''
    $link.WorkingDirectory = $destination
    $link.Description = '反重力更新后恢复已安装的社区版功能'
    $antigravity = Join-Path $env:LOCALAPPDATA 'Programs\antigravity\Antigravity.exe'
    if (Test-Path -LiteralPath $antigravity -PathType Leaf) { $link.IconLocation = "$antigravity,0" }
    $link.Save()
    Write-Output "桌面入口：$shortcut"
} else {
    Write-Output "构建目录：$destination"
}
