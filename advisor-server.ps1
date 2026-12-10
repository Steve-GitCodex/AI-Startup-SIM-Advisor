param([int]$Port = 47615, [int]$IdleMinutes = 20)

$root = $PSScriptRoot
$saves = Join-Path $env:USERPROFILE 'AppData\LocalLow\DefaultCompany\AI Startup Simulator\Saves'
$types = @{ '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.css' = 'text/css; charset=utf-8' }

function Read-Shared([string]$path) {
    for ($i = 0; $i -lt 5; $i++) {
        try {
            $stream = [IO.File]::Open($path, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite -bor [IO.FileShare]::Delete)
            try {
                $buffer = New-Object IO.MemoryStream
                $stream.CopyTo($buffer)
                return $buffer.ToArray()
            } finally { $stream.Dispose() }
        } catch { Start-Sleep -Milliseconds 250 }
    }
    return $null
}

function Get-Slots {
    Get-ChildItem -LiteralPath $saves -File -ErrorAction SilentlyContinue |
        Where-Object { $_.Name -match '^save_(\d+)\.dat$' } |
        ForEach-Object { [ordered]@{ slot = [int]$Matches[1]; modified = $_.LastWriteTimeUtc.ToString('o'); size = $_.Length } }
}

function Send([System.Net.HttpListenerResponse]$res, [int]$status, [string]$type, [byte[]]$body) {
    $res.StatusCode = $status
    $res.ContentType = $type
    $res.Headers['Cache-Control'] = 'no-store'
    $res.ContentLength64 = $body.Length
    $res.OutputStream.Write($body, 0, $body.Length)
    $res.Close()
}

function Send-Text($res, [int]$status, [string]$type, [string]$text) {
    Send $res $status $type ([Text.Encoding]::UTF8.GetBytes($text))
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
try { $listener.Start() } catch { exit 0 }

$lastRequest = Get-Date
while ($listener.IsListening) {
    $pending = $listener.BeginGetContext($null, $null)
    while (-not $pending.AsyncWaitHandle.WaitOne(1000)) {
        if ((Get-Date) - $lastRequest -gt [TimeSpan]::FromMinutes($IdleMinutes)) { $listener.Stop(); exit 0 }
    }
    $ctx = $listener.EndGetContext($pending)
    $lastRequest = Get-Date
    $path = $ctx.Request.Url.AbsolutePath
    $res = $ctx.Response
    try {
        if ($path -eq '/api/slots') {
            Send-Text $res 200 'application/json' (ConvertTo-Json -Compress -InputObject @(Get-Slots))
        } elseif ($path -match '^/api/save/(\d+)$') {
            $file = Join-Path $saves "save_$([int]$Matches[1]).dat"
            $bytes = if (Test-Path -LiteralPath $file) { Read-Shared $file } else { $null }
            if ($null -eq $bytes) { Send-Text $res 404 'text/plain' 'no such slot' } else { Send $res 200 'application/octet-stream' $bytes }
        } else {
            $name = if ($path -eq '/') { 'index.html' } else { $path.TrimStart('/') }
            $ext = [IO.Path]::GetExtension($name).ToLowerInvariant()
            $file = Join-Path $root $name
            if ($name -match '^[\w.-]+$' -and $types.ContainsKey($ext) -and (Test-Path -LiteralPath $file)) {
                Send $res 200 $types[$ext] ([IO.File]::ReadAllBytes($file))
            } else { Send-Text $res 404 'text/plain' 'not found' }
        }
    } catch { try { $res.Abort() } catch {} }
}
