#Requires -Version 5.1
# Installs NetEarth for the current user and downloads the location databases from DB-IP.
# Uses the netearth.exe beside this script, or builds one when there is none.
param([switch]$NoData, [string[]]$Month)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$app = Join-Path $env:LOCALAPPDATA 'Programs\NetEarth'
$data = Join-Path $env:LOCALAPPDATA 'NetEarth'
New-Item -ItemType Directory -Force $app, $data | Out-Null

$exe = Join-Path $PSScriptRoot 'netearth.exe'
if (-not (Test-Path $exe)) {
    if (-not (Get-Command blood -ErrorAction SilentlyContinue)) { throw 'The BloodLang compiler is not on PATH. See README.md.' }
    Push-Location $PSScriptRoot
    try {
        & blood build app.main -o netearth.exe
        if ($LASTEXITCODE) { throw 'The build failed.' }
    } finally { Pop-Location }
}
Copy-Item $exe $app -Force
$icon = @('netearth.ico', 'assets\netearth.ico') | ForEach-Object { Join-Path $PSScriptRoot $_ } | Where-Object { Test-Path $_ } | Select-Object -First 1
Copy-Item $icon $app -Force

$link = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path ([Environment]::GetFolderPath('Programs')) 'NetEarth.lnk'))
$link.TargetPath = Join-Path $app 'netearth.exe'
$link.IconLocation = Join-Path $app 'netearth.ico'
$link.Description = 'See where your internet goes.'
$link.Save()

if (-not $NoData) {
    # DB-IP can publish a month's files late, so last month's are the fallback.
    $now = (Get-Date).ToUniversalTime()
    $months = @(if ($Month) { $Month } else { $now.ToString('yyyy-MM'); $now.AddMonths(-1).ToString('yyyy-MM') })
    foreach ($kind in 'city', 'asn') {
        $out = Join-Path $data "$kind.mmdb"
        if (Test-Path $out) { "Keeping $out"; continue }
        foreach ($m in $months) {
            "Downloading the $kind database for $m (DB-IP Lite, CC BY 4.0)"
            try {
                Invoke-WebRequest -UseBasicParsing "https://download.db-ip.com/free/dbip-$kind-lite-$m.mmdb.gz" -OutFile "$out.gz.part"
                break
            } catch { if ($m -eq $months[-1]) { throw } }
        }
        $in = [IO.Compression.GZipStream]::new([IO.File]::OpenRead("$out.gz.part"), [IO.Compression.CompressionMode]::Decompress)
        $to = [IO.File]::Create("$out.part")
        try { $in.CopyTo($to) } finally { $to.Dispose(); $in.Dispose() }
        Move-Item "$out.part" $out
        Remove-Item "$out.gz.part"
    }
}
"Installed $app\netearth.exe. Open NetEarth from the Start menu."
