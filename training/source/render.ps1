param([string]$Deck, [string]$OutDir, [string]$Only = "")
New-Item -ItemType Directory -Force $OutDir | Out-Null
$pp = New-Object -ComObject PowerPoint.Application
try {
  $p = $pp.Presentations.Open($Deck, -1, 0, 0)
  $n = $p.Slides.Count
  $want = if ($Only) { $Only.Split(",") | ForEach-Object { [int]$_ } } else { 1..$n }
  foreach ($i in $want) {
    $f = Join-Path $OutDir ("s{0:D2}.png" -f $i)
    $p.Slides.Item($i).Export($f, "PNG", 1600, 900)
  }
  "slides: $n"
  $p.Close()
} finally {
  $pp.Quit()
  [System.Runtime.InteropServices.Marshal]::ReleaseComObject($pp) | Out-Null
}
