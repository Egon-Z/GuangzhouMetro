param([switch]$NoOpen)

$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$utf8 = [Text.Encoding]::UTF8

function Read-ProjectFile([string]$relativePath) {
    return [IO.File]::ReadAllText((Join-Path $root $relativePath), $utf8)
}

try {
    $html = Read-ProjectFile 'index.html'
    $html = $html -replace '(?m)^ +<link rel="(manifest|apple-touch-icon)"[^>]*>', ''
    $css = Read-ProjectFile 'style.css'
    $script = Read-ProjectFile 'app.js'

    $dataFiles = @{
        './data/lines.json' = 'data/lines.json'
        './data/stations.json' = 'data/stations.json'
        './data/layouts.json' = 'data/layouts.json'
    }

    $entries = foreach ($url in $dataFiles.Keys) {
        $json = Read-ProjectFile $dataFiles[$url]
        $null = $json | ConvertFrom-Json
        $safeJson = $json.Replace('</', '<\/')
        '"' + $url + '": ' + $safeJson
    }

    $dataScript = 'const localPreviewData = {' + ($entries -join ',') + '};' +
        'const onlineFetch = window.fetch.bind(window); window.fetch = async (url,options) => Object.prototype.hasOwnProperty.call(localPreviewData,url) ? {ok:true,text:async()=>JSON.stringify(localPreviewData[url])} : onlineFetch(url,options);'

    $styleTag = '<link rel="stylesheet" href="style.css">'
    $scriptTag = '<script src="app.js"></script>'
    if (-not $html.Contains($styleTag) -or -not $html.Contains($scriptTag)) {
        throw 'index.html 的样式或脚本引用与启动脚本不匹配。'
    }

    $html = $html.Replace($styleTag, '<style>' + $css + '</style>')
    $html = $html.Replace($scriptTag, '<script>' + $dataScript + '</script><script>' + $script + '</script>')

    $previewDir = Join-Path $root '.local'
    [IO.Directory]::CreateDirectory($previewDir) | Out-Null
    $previewPath = Join-Path $previewDir 'preview.html'
    [IO.File]::WriteAllText($previewPath, $html, [Text.UTF8Encoding]::new($false))

    Write-Host "预览已生成：$previewPath"
    if (-not $NoOpen) { Invoke-Item -LiteralPath $previewPath }
} catch {
    Write-Error "启动失败：$($_.Exception.Message)"
    exit 1
}
