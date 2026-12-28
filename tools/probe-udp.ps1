# Windows-only diagnostic. Uses loopback and reads provider metadata without starting a trace.
$ErrorActionPreference = 'Stop'
foreach ($ip in [Net.IPAddress]::Loopback, [Net.IPAddress]::IPv6Loopback) {
    if ($ip.AddressFamily -eq 'InterNetworkV6' -and ![Net.Sockets.Socket]::OSSupportsIPv6) {
        Write-Warning 'IPv6 unavailable'
        continue
    }
    $receiver = [Net.Sockets.UdpClient]::new([Net.IPEndPoint]::new($ip, 0))
    $sender = $null
    try {
        $sender = [Net.Sockets.UdpClient]::new($ip.AddressFamily)
        $sender.Connect($receiver.Client.LocalEndPoint)
        $receiver.Client.ReceiveTimeout = 2000
        $null = $sender.Send([byte[]]@(42), 1)
        $source = $null
        $data = $receiver.Receive([ref]$source)
        $port = $sender.Client.LocalEndPoint.Port
        if ($data.Length -ne 1 -or $data[0] -ne 42 -or $source.Port -ne $port) {
            throw 'Unexpected loopback datagram'
        }
        $row = Get-NetUDPEndpoint -OwningProcess $PID -LocalPort $port
        $remote = @($row.PSObject.Properties.Name -like 'Remote*')
        [pscustomobject]@{
            Family = $ip.AddressFamily
            PeerKnownToSender = $sender.Client.RemoteEndPoint.ToString()
            TableLocalPort = $row.LocalPort
            TablePID = $row.OwningProcess
            TableRemoteFields = $remote.Count
        } | Format-List
    } finally {
        if ($sender) { $sender.Dispose() }
        $receiver.Dispose()
    }
}

$provider = Get-WinEvent -ListProvider 'Microsoft-Windows-Kernel-Network'
foreach ($event in $provider.Events) {
    if ($event.Task.Name -ne 'KERNEL_NETWORK_TASK_UDPIP') { continue }
    $fields = ([xml]$event.Template).template.data
    $address = $fields | Where-Object name -eq 'daddr'
    if (!$address) { continue }
    "Event $($event.Id) $($event.Opcode.Name) $($address.outType)  $($fields.name -join ', ')"
}
