# launch.ps1 —— 桌面快捷方式点的那一下
#
# 做两件事：
#   1) 本机 8765 没在服务，就悄悄起一个（serve.ps1，最小化无窗口）
#   2) 用 Chrome / Edge 的 app 模式打开，得到「没有地址栏、独立窗口」的效果
#
# 想停掉后台服务：任务管理器里结束 powershell 进程，或重启电脑。

$ErrorActionPreference = 'Continue'

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$port = 8765
$url  = "http://127.0.0.1:$port/index.html"

function Test-Port {
    $c = New-Object System.Net.Sockets.TcpClient
    try {
        $c.Connect('127.0.0.1', $port)
        $c.Close()
        return $true
    } catch {
        try { $c.Close() } catch { }
        return $false
    }
}

if (-not (Test-Port)) {
    Start-Process -FilePath 'powershell.exe' -WindowStyle Hidden -ArgumentList @(
        '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $root 'serve.ps1')
    ) | Out-Null

    for ($i = 0; $i -lt 60; $i++) {
        if (Test-Port) { break }
        Start-Sleep -Milliseconds 150
    }
}

$chrome = Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe'
$edge   = Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'
$edge2  = Join-Path $env:ProgramFiles 'Microsoft\Edge\Application\msedge.exe'

$appArgs = @("--app=$url", '--window-size=520,940')

if (Test-Path $chrome) {
    Start-Process -FilePath $chrome -ArgumentList $appArgs
} elseif (Test-Path $edge) {
    Start-Process -FilePath $edge -ArgumentList $appArgs
} elseif (Test-Path $edge2) {
    Start-Process -FilePath $edge2 -ArgumentList $appArgs
} else {
    Start-Process $url
}
