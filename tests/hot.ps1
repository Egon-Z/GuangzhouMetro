$ErrorActionPreference = 'Stop'
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    $jdk = if ($env:JAVA_HOME) { "$env:JAVA_HOME\bin" } elseif (Test-Path 'D:\Java\jdk-21\bin\java.exe') { 'D:\Java\jdk-21\bin' } else { Split-Path (Get-Command javac.exe).Source }
    $out = (New-Item -ItemType Directory -Force ('.local\test-'+[Guid]::NewGuid().ToString('N'))).FullName
    node tests/helpers/hot-fixture.cjs $out
    if ($LASTEXITCODE) { throw 'Test fixture generation failed' }
    & "$jdk\javac.exe" -encoding UTF-8 -d $out packaging/HotPage.java tests/HotTest.java
    if ($LASTEXITCODE) { throw 'Java compile failed' }
    & "$jdk\java.exe" -cp $out com.egon.guangzhoumetro.HotTest $out
    if ($LASTEXITCODE) { throw 'Java test failed' }
    & "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /codepage:65001 "/out:$out\test.exe" packaging\HotPage.cs tests\HotTest.cs
    if ($LASTEXITCODE) { throw 'C# compile failed' }
    & "$out\test.exe" $out
    if ($LASTEXITCODE) { throw 'C# test failed' }
} finally { Pop-Location }
