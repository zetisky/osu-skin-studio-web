param(
    [int]$Port = 8765,
    [switch]$NoBrowser
)

$ErrorActionPreference = 'Stop'

$rootFull = [System.IO.Path]::GetFullPath($PSScriptRoot)
if (-not $rootFull.EndsWith([System.IO.Path]::DirectorySeparatorChar)) {
    $rootFull = $rootFull + [System.IO.Path]::DirectorySeparatorChar
}

# Strict allowlist of web-servable asset extensions (blocks .ps1, .bat, .md, LICENSE, etc.)
$mimeTypes = @{
    '.html'  = 'text/html; charset=utf-8'
    '.htm'   = 'text/html; charset=utf-8'
    '.css'   = 'text/css; charset=utf-8'
    '.js'    = 'application/javascript; charset=utf-8'
    '.mjs'   = 'application/javascript; charset=utf-8'
    '.json'  = 'application/json; charset=utf-8'
    '.png'   = 'image/png'
    '.jpg'   = 'image/jpeg'
    '.jpeg'  = 'image/jpeg'
    '.gif'   = 'image/gif'
    '.svg'   = 'image/svg+xml'
    '.ico'   = 'image/x-icon'
    '.webp'  = 'image/webp'
    '.wav'   = 'audio/wav'
    '.mp3'   = 'audio/mpeg'
    '.ogg'   = 'audio/ogg'
    '.ttf'   = 'font/ttf'
    '.otf'   = 'font/otf'
    '.woff2' = 'font/woff2'
}

$cspPolicy = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob: data:; font-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'"

function Send-HttpResponse {
    param(
        [System.IO.Stream]$Stream,
        [int]$StatusCode,
        [string]$Reason,
        [string]$ContentType,
        [byte[]]$Body,
        [switch]$HeadOnly
    )
    $header = "HTTP/1.1 $StatusCode $Reason`r`n" +
              "Content-Type: $ContentType`r`n" +
              "Content-Length: $($Body.Length)`r`n" +
              "Cache-Control: no-store`r`n" +
              "X-Content-Type-Options: nosniff`r`n" +
              "X-Frame-Options: DENY`r`n" +
              "Referrer-Policy: no-referrer`r`n" +
              "Content-Security-Policy: $cspPolicy`r`n" +
              "Connection: close`r`n`r`n"
    $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($header)
    $Stream.Write($headerBytes, 0, $headerBytes.Length)
    if (-not $HeadOnly -and $Body.Length -gt 0) {
        $Stream.Write($Body, 0, $Body.Length)
    }
    $Stream.Flush()
}

$ip = [System.Net.IPAddress]::Loopback
$listener = New-Object System.Net.Sockets.TcpListener($ip, $Port)
$urlPrefix = "http://127.0.0.1:$Port/"

try {
    $listener.Start()
    Write-Host "osu! Skin Studio Web ativo em $urlPrefix"
    Write-Host "Pasta raiz: $rootFull"
    Write-Host "Pressione Ctrl+C para encerrar."

    if (-not $NoBrowser) {
        Start-Process $urlPrefix
    }

    while ($true) {
        $client = $listener.AcceptTcpClient()
        try {
            $client.ReceiveTimeout = 5000
            $client.SendTimeout = 5000
            $stream = $client.GetStream()
            $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::ASCII, $false, 1024, $true)
            $requestLine = $reader.ReadLine()
            if ([string]::IsNullOrEmpty($requestLine)) {
                continue
            }

            # Drain headers with strict cap to prevent unbounded header loops
            $headerCount = 0
            while ($true) {
                $hdr = $reader.ReadLine()
                if ([string]::IsNullOrEmpty($hdr)) { break }
                $headerCount++
                if ($headerCount -gt 64) {
                    $err = [System.Text.Encoding]::UTF8.GetBytes('431 Request Header Fields Too Large')
                    Send-HttpResponse -Stream $stream -StatusCode 431 -Reason 'Request Header Fields Too Large' -ContentType 'text/plain; charset=utf-8' -Body $err
                    throw 'Header limit exceeded'
                }
            }

            $parts = $requestLine.Split(' ')
            if ($parts.Length -lt 2) {
                $err = [System.Text.Encoding]::UTF8.GetBytes('400 Bad Request')
                Send-HttpResponse -Stream $stream -StatusCode 400 -Reason 'Bad Request' -ContentType 'text/plain; charset=utf-8' -Body $err
                continue
            }

            $method = $parts[0].ToUpperInvariant()
            if ($method -ne 'GET' -and $method -ne 'HEAD') {
                $err = [System.Text.Encoding]::UTF8.GetBytes('405 Method Not Allowed')
                Send-HttpResponse -Stream $stream -StatusCode 405 -Reason 'Method Not Allowed' -ContentType 'text/plain; charset=utf-8' -Body $err
                continue
            }

            $target = $parts[1]
            $qIdx = $target.IndexOf('?')
            if ($qIdx -ge 0) { $target = $target.Substring(0, $qIdx) }
            $decodedPath = [System.Uri]::UnescapeDataString($target)

            if ($decodedPath -eq '/' -or [string]::IsNullOrEmpty($decodedPath)) {
                $relPath = 'index.html'
            } else {
                $relPath = $decodedPath.TrimStart('/')
            }

            # Block null bytes, traversal, and ANY hidden dotfile/dotdir segment (.git, .gitignore, .env, etc.)
            if ($relPath.Contains([char]0) -or $relPath.Contains('\..') -or $relPath.Contains('/..') -or $relPath -eq '..') {
                $err = [System.Text.Encoding]::UTF8.GetBytes('403 Forbidden')
                Send-HttpResponse -Stream $stream -StatusCode 403 -Reason 'Forbidden' -ContentType 'text/plain; charset=utf-8' -Body $err
                continue
            }

            $segments = $relPath -split '[/\\]'
            $hasHiddenSegment = $false
            foreach ($seg in $segments) {
                if ($seg.StartsWith('.') -and $seg.Length -gt 0) {
                    $hasHiddenSegment = $true
                    break
                }
            }
            if ($hasHiddenSegment) {
                $err = [System.Text.Encoding]::UTF8.GetBytes('403 Forbidden')
                Send-HttpResponse -Stream $stream -StatusCode 403 -Reason 'Forbidden' -ContentType 'text/plain; charset=utf-8' -Body $err
                continue
            }

            $relNative = $relPath.Replace('/', [System.IO.Path]::DirectorySeparatorChar)
            $combined = [System.IO.Path]::Combine($rootFull, $relNative)
            $fullPath = [System.IO.Path]::GetFullPath($combined)

            if (-not $fullPath.StartsWith($rootFull, [System.StringComparison]::OrdinalIgnoreCase)) {
                $err = [System.Text.Encoding]::UTF8.GetBytes('403 Forbidden')
                Send-HttpResponse -Stream $stream -StatusCode 403 -Reason 'Forbidden' -ContentType 'text/plain; charset=utf-8' -Body $err
                continue
            }

            $ext = [System.IO.Path]::GetExtension($fullPath).ToLowerInvariant()
            if (-not $mimeTypes.ContainsKey($ext)) {
                $err = [System.Text.Encoding]::UTF8.GetBytes('403 Forbidden')
                Send-HttpResponse -Stream $stream -StatusCode 403 -Reason 'Forbidden' -ContentType 'text/plain; charset=utf-8' -Body $err
                continue
            }

            if (-not (Test-Path -LiteralPath $fullPath -PathType Leaf)) {
                $err = [System.Text.Encoding]::UTF8.GetBytes('404 Not Found')
                Send-HttpResponse -Stream $stream -StatusCode 404 -Reason 'Not Found' -ContentType 'text/plain; charset=utf-8' -Body $err
                continue
            }

            $contentType = $mimeTypes[$ext]
            $fileBytes = [System.IO.File]::ReadAllBytes($fullPath)
            Send-HttpResponse -Stream $stream -StatusCode 200 -Reason 'OK' -ContentType $contentType -Body $fileBytes -HeadOnly:($method -eq 'HEAD')
        } catch {
            # Ignore client disconnects or transient errors
        } finally {
            $client.Close()
        }
    }
} finally {
    $listener.Stop()
}
