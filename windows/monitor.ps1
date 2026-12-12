# AiUpScale: find the screen's top refresh rate (Hz). Prints one JSON line. Reads display info only.
$max = 0; $cur = 0
try {
  Get-CimInstance -Namespace root\wmi -ClassName WmiMonitorListedSupportedSourceModes -ErrorAction Stop | ForEach-Object {
    foreach ($m in $_.MonitorSourceModes) {
      if ($m.VerticalRefreshRateDenominator -gt 0) {
        $r = [math]::Round($m.VerticalRefreshRateNumerator / $m.VerticalRefreshRateDenominator)
        if ($r -gt $max) { $max = $r }
      }
    }
  }
} catch {}
try { $cur = [int](Get-CimInstance Win32_VideoController | Measure-Object CurrentRefreshRate -Maximum).Maximum } catch {}
if ($max -lt $cur) { $max = $cur }
Write-Output ('{"max":' + $max + ',"current":' + $cur + '}')
