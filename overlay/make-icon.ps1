Add-Type -AssemblyName System.Drawing
$out = Join-Path $PSScriptRoot "icon.ico"
$png = Join-Path $PSScriptRoot "icon.png"
$sizes = 16, 24, 32, 48, 64, 128, 256

function New-IconBitmap([int]$size) {
  $bmp = New-Object Drawing.Bitmap $size, $size
  $g = [Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = "AntiAlias"
  $g.TextRenderingHint = "AntiAliasGridFit"
  $rect = New-Object Drawing.RectangleF 0, 0, ($size - 1), ($size - 1)
  $brush = New-Object Drawing.Drawing2D.LinearGradientBrush $rect, ([Drawing.Color]::FromArgb(255, 109, 140, 255)), ([Drawing.Color]::FromArgb(255, 38, 48, 143)), 60
  $g.FillEllipse($brush, $rect)
  $ring = New-Object Drawing.Pen ([Drawing.Color]::FromArgb(70, 255, 255, 255)), ([Math]::Max(1, $size / 32))
  $g.DrawEllipse($ring, $rect)
  $font = New-Object Drawing.Font "Segoe UI", ($size * 0.36), ([Drawing.FontStyle]::Bold), ([Drawing.GraphicsUnit]::Pixel)
  $fmt = New-Object Drawing.StringFormat
  $fmt.Alignment = "Center"; $fmt.LineAlignment = "Center"
  $g.DrawString("AI", $font, [Drawing.Brushes]::White, $rect, $fmt)
  $g.Dispose()
  $bmp
}

$images = foreach ($s in $sizes) {
  $bmp = New-IconBitmap $s
  $ms = New-Object IO.MemoryStream
  $bmp.Save($ms, [Drawing.Imaging.ImageFormat]::Png)
  if ($s -eq 256) { $bmp.Save($png, [Drawing.Imaging.ImageFormat]::Png) }
  $bmp.Dispose()
  , $ms.ToArray()
}

$fs = [IO.File]::Create($out)
$w = New-Object IO.BinaryWriter $fs
$w.Write([UInt16]0); $w.Write([UInt16]1); $w.Write([UInt16]$sizes.Count)
$offset = 6 + 16 * $sizes.Count
for ($i = 0; $i -lt $sizes.Count; $i++) {
  $s = $sizes[$i]
  $w.Write([byte]($(if ($s -ge 256) { 0 } else { $s }))); $w.Write([byte]($(if ($s -ge 256) { 0 } else { $s })))
  $w.Write([byte]0); $w.Write([byte]0); $w.Write([UInt16]1); $w.Write([UInt16]32)
  $w.Write([UInt32]$images[$i].Length); $w.Write([UInt32]$offset)
  $offset += $images[$i].Length
}
foreach ($img in $images) { $w.Write($img) }
$w.Close()
