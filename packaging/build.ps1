param([ValidateSet('All','Windows','Android','Hot')][string]$Target='All')
$ErrorActionPreference='Stop'
$root=Split-Path -Parent $PSScriptRoot
$tools=Join-Path $root '.local\toolchain'
$release=Join-Path $root '.local\release'
$work=Join-Path $root ('.local\build-'+[Guid]::NewGuid().ToString('N'))
$utf8=[Text.UTF8Encoding]::new($false)
function RunTool($file,[string[]]$arguments) {
    & $file @arguments
    if ($LASTEXITCODE -ne 0) { throw "$file failed ($LASTEXITCODE)" }
}
function Get-PackageFiles($key,$url,$hash,$required) {
    $zip=Join-Path $tools "$key.zip"
    if (!(Test-Path $zip)) {
        RunTool 'curl.exe' @('-fsSL','--retry','2','-o',"$zip.partial",$url)
        Move-Item -LiteralPath "$zip.partial" -Destination $zip
    }
    if ((Get-FileHash $zip).Hash -ne $hash) { throw "SHA256 mismatch: $zip" }
    $dir=Join-Path $tools $key
    if (!(Test-Path (Join-Path $dir $required))) {
        New-Item -ItemType Directory -Force $dir | Out-Null
        RunTool 'tar.exe' @('-xf',$zip,'-C',$dir)
    }
}
New-Item -ItemType Directory -Force $tools,$release,$work,"$work\assets" | Out-Null
& "$root\start.ps1" -NoOpen
$html=[IO.File]::ReadAllText("$root\.local\preview.html")
$html=$html -replace '(?s)<details class="panel" id="offline-panel">.*?</details>', ''
$html=$html.Replace('if (globalThis.navigator && globalThis.location) setupOffline();','')
if ($html.Contains('id="offline-panel"') -or $html.Contains(') setupOffline();')) { throw 'Unexpected offline panel structure' }
$anchor='const url = URL.createObjectURL(new Blob([JSON.stringify(backup'
if (!$html.Contains($anchor)) { throw 'Update the native export hook before building' }
$html=$html.Replace($anchor,'if (window.MetroBackup) { window.MetroBackup.save(JSON.stringify(backup, null, 2)); return; }' + $anchor)
$html=$html.Replace('<title>广州地铁打卡地图</title>','<title>广州地铁打卡</title>')
[IO.File]::WriteAllText("$work\assets\map.html",$html,$utf8)
if ($Target -eq 'Hot') {
    RunTool 'node.exe' @("$PSScriptRoot\hot.cjs","$work\assets\map.html")
    return
}
Copy-Item "$PSScriptRoot\hot-public.txt" "$work\assets\hot-public.txt"
if ($Target -ne 'Android') {
    Get-PackageFiles 'wv' 'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/1.0.2903.40/microsoft.web.webview2.1.0.2903.40.nupkg' 'EF128016DD1E51C59178C827ED5B8AA3322C57AFA8675D930F8109505542AD74' 'lib\net462\Microsoft.Web.WebView2.Core.dll'
    $wv="$tools\wv\lib\net462"
    $core="$wv\Microsoft.Web.WebView2.Core.dll"
    $forms="$wv\Microsoft.Web.WebView2.WinForms.dll"
    $loader="$tools\wv\build\native\x64\WebView2Loader.dll"
    $png=[IO.File]::ReadAllBytes("$root\icon-192.png")
    $icon=[IO.BinaryWriter]::new([IO.File]::Create("$work\metro.ico"))
    try {
        $icon.Write([byte[]](0,0,1,0,1,0,192,192,0,0,1,0,32,0))
        $icon.Write([int]$png.Length)
        $icon.Write([int]22)
        $icon.Write($png)
    } finally { $icon.Dispose() }
    $exe="GuangzhouMetro.exe"
    RunTool "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" @('/nologo','/target:winexe','/platform:x64','/codepage:65001','/optimize+',"/out:$work\$exe","/win32icon:$work\metro.ico",
        "/r:$core","/r:$forms",'/r:System.Windows.Forms.dll','/r:System.Drawing.dll',
        "/resource:$core,Microsoft.Web.WebView2.Core.dll","/resource:$forms,Microsoft.Web.WebView2.WinForms.dll",
        "/resource:$work\assets\hot-public.txt,hot-public.txt","/resource:$loader,WebView2Loader.dll","/resource:$work\assets\map.html,map.html",
        "/resource:$tools\wv\NOTICE.txt,NOTICE.txt","/resource:$tools\wv\LICENSE.txt,LICENSE.txt",'/r:System.Net.Http.dll','/r:System.Web.Extensions.dll',"$PSScriptRoot\DesktopUpdates.cs","$PSScriptRoot\Metro.cs","$PSScriptRoot\HotPage.cs")
    Copy-Item -LiteralPath "$work\$exe" -Destination $release -Force
    Copy-Item -LiteralPath "$tools\wv\NOTICE.txt","$tools\wv\LICENSE.txt" -Destination $release -Force
    Compress-Archive -Path "$release\$exe","$release\NOTICE.txt","$release\LICENSE.txt" -DestinationPath "$release\GuangzhouMetro-Windows-x64.zip" -Force
}
if ($Target -ne 'Windows') {
    Get-PackageFiles 'bt' 'https://dl.google.com/android/repository/build-tools_r35_windows.zip' '5753C679A1B90BCF6FBC9945A2CE39DFB9E74F1DF0831A1E1866AE5B594326F0' 'android-15\aapt2.exe'
    Get-PackageFiles 'platform' 'https://dl.google.com/android/repository/platform-35_r02.zip' '0988CACAD01B38A18A47BAC14A0695F246BC76C1B06C0EEB8EB0DC825AB0C8E0' 'android-35\android.jar'
    $bin=if ($env:JAVA_HOME) { "$env:JAVA_HOME\bin" } elseif (Test-Path 'D:\Java\jdk-21\bin\javac.exe') { 'D:\Java\jdk-21\bin' } else { Split-Path (Get-Command javac.exe).Source }
    $bt="$tools\bt\android-15"
    $android="$tools\platform\android-35\android.jar"
    New-Item -ItemType Directory -Force "$work\res\drawable-nodpi","$work\classes" | Out-Null
    Copy-Item "$root\icon-512.png" "$work\res\drawable-nodpi\metro.png"
    RunTool "$bt\aapt2.exe" @('compile','--dir',"$work\res",'-o',"$work\res.zip")
    RunTool "$bt\aapt2.exe" @('link','-I',$android,'--manifest',"$PSScriptRoot\AndroidManifest.xml",'-A',"$work\assets",'-o',"$work\unsigned.apk","$work\res.zip")
    RunTool "$bin\javac.exe" @('-encoding','UTF-8','-source','8','-target','8','-Xlint:-options','-J-Duser.language=en','-bootclasspath',"$android;$bt\core-lambda-stubs.jar",'-d',"$work\classes","$PSScriptRoot\MainActivity.java","$PSScriptRoot\Updates.java","$PSScriptRoot\HotPage.java")
    RunTool "$bin\jar.exe" @('cf',"$work\app.jar",'-C',"$work\classes",'.')
    RunTool "$bin\java.exe" @('-cp',"$bt\lib\d8.jar",'com.android.tools.r8.D8','--release','--min-api','26','--lib',$android,'--output',$work,"$work\app.jar")
    RunTool "$bin\jar.exe" @('uf',"$work\unsigned.apk",'-C',$work,'classes.dex')
    RunTool "$bt\zipalign.exe" @('-f','4',"$work\unsigned.apk","$work\aligned.apk")
    $keys="$root\.local\signing"
    New-Item -ItemType Directory -Force $keys | Out-Null
    $key="$keys\egon.p12"
    $pw="$keys\password.txt"
    if (!(Test-Path $key) -and !(Test-Path $pw)) {
        if (Test-Path "$release\GuangzhouMetro.apk") { throw 'Restore the original signing key before updating.' }
        $bytes=New-Object byte[] 32
        [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
        [IO.File]::WriteAllText($pw,[Convert]::ToBase64String($bytes),$utf8)
        RunTool "$bin\keytool.exe" @('-genkeypair','-alias','egon','-keyalg','RSA','-keysize','3072','-validity','12000','-dname','CN=Egon','-keystore',$key,'-storetype','PKCS12','-storepass:file',$pw)
    }
    RunTool "$bin\java.exe" @('-jar',"$bt\lib\apksigner.jar",'sign','--ks',$key,'--ks-pass',"file:$pw",'--ks-key-alias','egon','--out',"$work\GuangzhouMetro.apk","$work\aligned.apk")
    RunTool "$bin\java.exe" @('-jar',"$bt\lib\apksigner.jar",'verify','--verbose','--print-certs',"$work\GuangzhouMetro.apk")
    RunTool "$bt\zipalign.exe" @('-c','4',"$work\GuangzhouMetro.apk")
    Copy-Item "$work\GuangzhouMetro.apk" $release -Force
}
Write-Host "Output: $release"
