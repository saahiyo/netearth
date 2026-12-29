# Check that NetEarth stays open. Only capture a screenshot when explicitly requested.
param([string]$Exe, [string]$Out)
$ErrorActionPreference = 'Stop'
$load = Start-Process curl.exe -PassThru -WindowStyle Hidden -ArgumentList '-s -4 -L -o NUL --limit-rate 100k --max-time 90 https://proof.ovh.net/files/100Mb.dat'
$p = Start-Process $Exe -PassThru
Start-Sleep 20
$p.Refresh()
if ($p.HasExited) { throw "NetEarth exited with $($p.ExitCode)" }
"window: '$($p.MainWindowTitle)', CPU $($p.CPU) s, memory $([int]($p.WorkingSet64 / 1MB)) MB"
if ($Out) {
    Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    $b = [Windows.Forms.SystemInformation]::VirtualScreen
    $bmp = [Drawing.Bitmap]::new($b.Width, $b.Height)
    $graphics = [Drawing.Graphics]::FromImage($bmp)
    try {
        $graphics.CopyFromScreen($b.Location, [Drawing.Point]::Empty, $b.Size)
        $bmp.Save($Out)
    } finally {
        $graphics.Dispose()
        $bmp.Dispose()
    }
}
if ($p.MainWindowTitle -ne 'NetEarth') { throw 'The window did not open' }
Stop-Process $p, $load -ErrorAction SilentlyContinue
