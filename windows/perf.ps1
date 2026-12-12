# AiUpScale usage reader (CPU + RAM only; GPU comes from the engine inside Docker).
# One JSON line every ~2 s: cpu_total = whole PC; ai_cpu / ai_ram = Docker's Linux VM (vmmemWSL / vmmem) = the engine.
# Windows performance counters only. Reads no files. Stops when the app closes.
param([int]$ParentPid = 0)
$ErrorActionPreference = "SilentlyContinue"
$cores = [Environment]::ProcessorCount
while ($true) {
  if ($ParentPid -gt 0 -and -not (Get-Process -Id $ParentPid -ErrorAction SilentlyContinue)) { exit }
  $p = Get-Process -Name vmmemWSL, vmmem | Sort-Object WorkingSet64 -Descending | Select-Object -First 1
  $o = [ordered]@{ cpu_total = 0; ai_cpu = 0; ai_ram = 0 }
  $paths = @('\Processor(_Total)\% Processor Time')
  if ($p) { $paths += "\Process($($p.ProcessName))\% Processor Time"; $o.ai_ram = $p.WorkingSet64 }
  try {
    foreach ($c in (Get-Counter -Counter $paths -SampleInterval 1 -MaxSamples 1).CounterSamples) {
      if ($c.Path -like '*processor(_total)*') { $o.cpu_total = [math]::Round($c.CookedValue, 1) }
      else { $o.ai_cpu = [math]::Round($c.CookedValue / $cores, 1) }
    }
  } catch {}
  [Console]::Out.WriteLine(($o | ConvertTo-Json -Compress)); [Console]::Out.Flush()
  Start-Sleep -Milliseconds 800
}
