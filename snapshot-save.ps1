param([Parameter(Mandatory = $true)][string]$Out)

$dir = Join-Path $env:USERPROFILE 'AppData\LocalLow\DefaultCompany\AI Startup Simulator\Saves'
$latest = Get-ChildItem -LiteralPath $dir -Filter 'save_*.dat' -File -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if ($null -eq $latest) { exit 0 }
$src = $latest.FullName

$bytes = $null
for ($i = 0; $i -lt 3 -and $null -eq $bytes; $i++) {
    try {
        $stream = [IO.File]::Open($src, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite)
        try {
            $buffer = New-Object IO.MemoryStream
            $stream.CopyTo($buffer)
            $bytes = $buffer.ToArray()
        } finally { $stream.Dispose() }
    } catch { Start-Sleep -Milliseconds 300 }
}
if ($null -eq $bytes) { exit 0 }

$snapshot = @{
    path     = $src
    modified = (Get-Item -LiteralPath $src).LastWriteTime.ToString('o')
    base64   = [Convert]::ToBase64String($bytes)
} | ConvertTo-Json -Compress
[IO.File]::WriteAllText($Out, "window.AISS_SAVE = $snapshot;", (New-Object Text.UTF8Encoding $false))
