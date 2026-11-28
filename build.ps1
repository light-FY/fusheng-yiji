# fusheng-yiji : offline APK build (no network, no gradle)
# usage: powershell -NoProfile -ExecutionPolicy Bypass -File build.ps1

$ErrorActionPreference = 'Stop'

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Sdk  = 'D:\Android\sdk'
$Bt   = Join-Path $Sdk 'build-tools\35.0.0'
$Aj   = Join-Path $Sdk 'platforms\android-36\android.jar'
$Jdk  = $env:JAVA_HOME
if (-not $Jdk) { throw 'JAVA_HOME not set' }
$Javac   = Join-Path $Jdk 'bin\javac.exe'
$JarTool = Join-Path $Jdk 'bin\jar.exe'
$KeyTool = Join-Path $Jdk 'bin\keytool.exe'

$Src  = Join-Path $Root 'app\src\main'
$B    = Join-Path $Root 'build'
$Dist = Join-Path $Root 'dist'
$Ks   = Join-Path $Root 'keystore\fusheng.keystore'
$KsPass = 'fusheng1'
$Alias  = 'fusheng'

function Step($t) { Write-Host "`n==> $t" -ForegroundColor Cyan }
function Check($what) { if ($LASTEXITCODE -ne 0) { throw "$what FAILED (exit $LASTEXITCODE)" } }

Step 'clean'
if (Test-Path $B) { Remove-Item $B -Recurse -Force }
New-Item -ItemType Directory -Force $B, "$B\classes", "$B\dex", $Dist | Out-Null

Step 'aapt2 compile'
& (Join-Path $Bt 'aapt2.exe') compile --dir (Join-Path $Src 'res') -o "$B\res.zip"
Check 'aapt2 compile'

Step 'aapt2 link'
& (Join-Path $Bt 'aapt2.exe') link `
    -o "$B\base.apk" `
    -I $Aj `
    --manifest (Join-Path $Src 'AndroidManifest.xml') `
    -A (Join-Path $Src 'assets') `
    --min-sdk-version 26 `
    --target-sdk-version 34 `
    --version-code 7 `
    --version-name '1.0.6' `
    "$B\res.zip"
Check 'aapt2 link'

Step 'javac'
$javaFiles = Get-ChildItem (Join-Path $Src 'java') -Recurse -Filter *.java | ForEach-Object { $_.FullName }
& $Javac -encoding UTF-8 -source 8 -target 8 -bootclasspath $Aj -classpath $Aj -d "$B\classes" @javaFiles
Check 'javac'

Step 'jar + d8'
& $JarTool cf "$B\classes.jar" -C "$B\classes" .
Check 'jar'
& (Join-Path $Bt 'd8.bat') --lib $Aj --min-api 26 --release --output "$B\dex" "$B\classes.jar"
Check 'd8'

Step 'pack apk'
python (Join-Path $Root 'tools\pack.py') "$B\base.apk" "$B\dex\classes.dex" "$B\unsigned.apk"
if ($LASTEXITCODE -ne 0) { throw 'pack FAILED' }

Step 'zipalign'
& (Join-Path $Bt 'zipalign.exe') -f 4 "$B\unsigned.apk" "$B\aligned.apk"
Check 'zipalign'

Step 'sign'
if (-not (Test-Path $Ks)) {
    New-Item -ItemType Directory -Force (Split-Path $Ks) | Out-Null
    & $KeyTool -genkeypair -v -keystore $Ks -alias $Alias `
        -keyalg RSA -keysize 2048 -validity 10000 `
        -storepass $KsPass -keypass $KsPass `
        -dname 'CN=Fusheng Yiji, OU=Personal, O=Personal, L=Shanghai, C=CN'
    Check 'keytool'
}

$apk = Join-Path $Dist 'fusheng-yiji-1.0.6.apk'
if (Test-Path $apk) { Remove-Item $apk -Force }

& (Join-Path $Bt 'apksigner.bat') sign `
    --ks $Ks --ks-key-alias $Alias `
    --ks-pass "pass:$KsPass" --key-pass "pass:$KsPass" `
    --min-sdk-version 26 --max-sdk-version 34 `
    --v1-signing-enabled true --v2-signing-enabled true --v3-signing-enabled true `
    --out $apk "$B\aligned.apk"
Check 'apksigner sign'

Step 'verify'
& (Join-Path $Bt 'apksigner.bat') verify --print-certs $apk
& (Join-Path $Bt 'aapt2.exe') dump badging $apk | Select-Object -First 6

$size = [math]::Round((Get-Item $apk).Length / 1MB, 2)
Write-Host "`nDONE: $apk  ($size MB)" -ForegroundColor Green
