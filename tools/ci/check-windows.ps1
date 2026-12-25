# Compares what NetEarth reads with Windows' own tools while a throttled download runs.
param([string]$Probe)
$ErrorActionPreference = 'Stop'
$load = Start-Process curl.exe -PassThru -WindowStyle Hidden -ArgumentList '-s -4 -L -o NUL --limit-rate 300k --max-time 60 https://proof.ovh.net/files/100Mb.dat'
Start-Sleep 3
$lines = & $Probe
if ($LASTEXITCODE) { throw "The probe exited with $LASTEXITCODE" }
$real = Get-NetTCPConnection
$lines | ForEach-Object { $_ }
$tcp = $lines | Where-Object { $_ -like "tcp`t*" } | ForEach-Object { , ($_ -split "`t") }
$mine = $tcp | Where-Object { $_[3] -eq 'Established' } | ForEach-Object { "$($_[1])|$($_[2])|$($_[4])" } | Sort-Object -Unique
$theirs = $real | Where-Object State -eq 'Established' | ForEach-Object {
    $l = $_.LocalAddress -replace '%.*'; $r = $_.RemoteAddress -replace '%.*'
    if ($l -like '*:*') { $l = "[$l]"; $r = "[$r]" }
    "$l`:$($_.LocalPort)|$r`:$($_.RemotePort)|$($_.OwningProcess)"
} | Sort-Object -Unique
$missing = $theirs | Where-Object { $_ -notin $mine }
"established: NetEarth $($mine.Count), Windows $($theirs.Count), only in Windows $(@($missing).Count)"
$missing
$c = $tcp | Where-Object { $_[4] -eq "$($load.Id)" -and $_[3] -eq 'Established' } | Select-Object -First 1
if (-not $c) { throw 'The test download is missing' }
if ($c[5] -ne 'curl.exe') { throw "Wrong process name: $($c[5])" }
"download: $($c[7]) bytes received in about 3 s, capped at 300 KB/s"
if ($c[7] -eq '-' -or [long]$c[7] -lt 300000 -or [long]$c[7] -gt 2500000) { throw 'The byte count is wrong' }
if (@($missing).Count -gt 5) { throw 'Too many connections are missing' }
if (-not ($lines | Where-Object { $_ -like "if`t*" })) { throw 'No interface was read' }
Stop-Process $load -ErrorAction SilentlyContinue
