param()
$ErrorActionPreference = 'Stop'
$nodeCommand = Get-Command node.exe -ErrorAction SilentlyContinue
if (-not $nodeCommand) {
    Write-Host 'Node.js 20+ is required. Install Node.js LTS and run test.cmd again.'
    exit 1
}
Push-Location -LiteralPath $PSScriptRoot
try {
    & $nodeCommand.Source --test tests/data.test.cjs tests/app.test.cjs tests/offline.test.cjs
    $testExit = $LASTEXITCODE
} finally {
    Pop-Location
}
exit $testExit
