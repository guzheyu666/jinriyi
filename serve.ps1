# serve.ps1 —— 本机小服务器
#
# 把项目目录用 http://127.0.0.1:8765/ 提供出去。
# 只在 127.0.0.1 上监听，外网访问不到；目的只有一个：
# 让浏览器可以「以 app 模式」打开这个站（没有地址栏，和装好的应用一样）。
#
# 为什么不用 file:// 直接打开：file:// 下 Service Worker 不工作、
# 读 data/advice-ai.json 也会被浏览器拦下来。走本机端口就没这些问题。

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$port = 8765
$prefix = "http://127.0.0.1:$port/"

# 已经有一个在跑，就安静退出（双击两次不会报错，也不会抢占端口）
$probe = New-Object System.Net.Sockets.TcpClient
try {
    $probe.Connect('127.0.0.1', $port)
    $probe.Close()
    exit 0
} catch {
    try { $probe.Close() } catch { }
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($prefix)
try {
    $listener.Start()
} catch {
    exit 1
}

$types = @{
    '.html'        = 'text/html; charset=utf-8'
    '.css'         = 'text/css; charset=utf-8'
    '.js'          = 'application/javascript; charset=utf-8'
    '.mjs'         = 'application/javascript; charset=utf-8'
    '.json'        = 'application/json; charset=utf-8'
    '.webmanifest' = 'application/manifest+json; charset=utf-8'
    '.svg'         = 'image/svg+xml'
    '.png'         = 'image/png'
    '.ico'         = 'image/x-icon'
    '.txt'         = 'text/plain; charset=utf-8'
    '.md'          = 'text/markdown; charset=utf-8'
}

while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    try {
        $rel = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath)
        if ($rel -eq '/' -or $rel -eq '') { $rel = '/index.html' }

        $full = [IO.Path]::GetFullPath((Join-Path $root ($rel.TrimStart('/'))))

        # 只允许读项目目录里的东西，别让人用 ../ 爬出去
        if (-not $full.StartsWith($root, 'OrdinalIgnoreCase') -or -not (Test-Path $full -PathType Leaf)) {
            $ctx.Response.StatusCode = 404
            $ctx.Response.Close()
            continue
        }

        $bytes = [IO.File]::ReadAllBytes($full)
        $ext = [IO.Path]::GetExtension($full).ToLower()
        $ctx.Response.ContentType = $(if ($types.ContainsKey($ext)) { $types[$ext] } else { 'application/octet-stream' })
        # 本地开发用：别缓存，改了文件刷新就能看到
        $ctx.Response.Headers.Add('Cache-Control', 'no-store')
        $ctx.Response.ContentLength64 = $bytes.Length
        $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
    } catch {
        try { $ctx.Response.StatusCode = 500 } catch { }
    } finally {
        try { $ctx.Response.Close() } catch { }
    }
}
