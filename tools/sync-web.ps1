# 把 app/src/main/assets/web 同步到各平台工程
# 改了 Web 代码后执行一次

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path | Split-Path -Parent
$Src = Join-Path $Root 'app\src\main\assets\web'

$targets = @(
    (Join-Path $Root 'platforms\harmony\entry\src\main\resources\rawfile\web'),
    (Join-Path $Root 'platforms\ios\Resources\web')
)

foreach ($t in $targets) {
    if (Test-Path $t) { Remove-Item $t -Recurse -Force }
    New-Item -ItemType Directory -Force (Split-Path $t -Parent) | Out-Null
    Copy-Item $Src $t -Recurse
    $n = (Get-ChildItem $t -Recurse -File).Count
    Write-Host "synced $n files -> $($t.Replace($Root + '\', ''))"
}
