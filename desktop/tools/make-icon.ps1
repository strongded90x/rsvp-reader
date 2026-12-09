# Рисует иконку RSVP Reader (тёмный скруглённый квадрат, «слово» с красной опорной чертой)
# и собирает многоразмерный .ico из PNG-кадров.  powershell -File make-icon.ps1 out.ico
param([string]$Out)
Add-Type -AssemblyName System.Drawing

function New-Frame([int]$s) {
  $bmp = New-Object System.Drawing.Bitmap $s, $s
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = 'AntiAlias'
  $g.TextRenderingHint = 'AntiAliasGridFit'
  $g.Clear([System.Drawing.Color]::Transparent)
  $r = [single]($s * 0.22)
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $w = [single]($s - 1)
  $p.AddArc(0, 0, $r * 2, $r * 2, 180, 90)
  $p.AddArc($w - $r * 2, 0, $r * 2, $r * 2, 270, 90)
  $p.AddArc($w - $r * 2, $w - $r * 2, $r * 2, $r * 2, 0, 90)
  $p.AddArc(0, $w - $r * 2, $r * 2, $r * 2, 90, 90)
  $p.CloseFigure()
  $g.FillPath((New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 18, 18, 21))), $p)
  $accent = [System.Drawing.Color]::FromArgb(255, 255, 90, 79)
  $light = [System.Drawing.Color]::FromArgb(255, 236, 236, 234)
  # опорные риски сверху и снизу
  $tick = [single][Math]::Max(1, $s * 0.05)
  $cx = [single]($s * 0.5)
  $g.FillRectangle((New-Object System.Drawing.SolidBrush $accent), $cx - $tick / 2, [single]($s * 0.17), $tick, [single]($s * 0.12))
  $g.FillRectangle((New-Object System.Drawing.SolidBrush $accent), $cx - $tick / 2, [single]($s * 0.71), $tick, [single]($s * 0.12))
  # «слово»: светлые полосы слева и справа, красная буква в центре
  $h = [single]($s * 0.2)
  $y = [single]($s * 0.4)
  $g.FillRectangle((New-Object System.Drawing.SolidBrush $light), [single]($s * 0.16), $y, [single]($s * 0.26), $h)
  $g.FillRectangle((New-Object System.Drawing.SolidBrush $accent), [single]($s * 0.45), $y, [single]($s * 0.1), $h)
  $g.FillRectangle((New-Object System.Drawing.SolidBrush $light), [single]($s * 0.58), $y, [single]($s * 0.26), $h)
  $g.Dispose()
  $ms = New-Object System.IO.MemoryStream
  $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
  return ,$ms.ToArray()
}

$sizes = 16, 24, 32, 48, 64, 128, 256
$frames = @()
foreach ($s in $sizes) { $frames += ,(New-Frame $s) }
$fs = [System.IO.File]::Create($Out)
$bw = New-Object System.IO.BinaryWriter $fs
$bw.Write([uint16]0); $bw.Write([uint16]1); $bw.Write([uint16]$sizes.Count)
$offset = 6 + 16 * $sizes.Count
for ($i = 0; $i -lt $sizes.Count; $i++) {
  $s = $sizes[$i]; $d = $frames[$i]
  $b = if ($s -ge 256) { 0 } else { $s }
  $bw.Write([byte]$b); $bw.Write([byte]$b); $bw.Write([byte]0); $bw.Write([byte]0)
  $bw.Write([uint16]1); $bw.Write([uint16]32); $bw.Write([uint32]$d.Length); $bw.Write([uint32]$offset)
  $offset += $d.Length
}
foreach ($d in $frames) { $bw.Write($d) }
$bw.Close()
