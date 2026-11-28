# build a preview copy of the web app with test hooks and data seeding
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path | Split-Path -Parent
$Site = Join-Path $Root 'preview\site'
$Src  = Join-Path $Root 'app\src\main\assets\web'

if (Test-Path $Site) { Remove-Item $Site -Recurse -Force }
New-Item -ItemType Directory -Force (Join-Path $Root 'preview') | Out-Null
Copy-Item $Src $Site -Recurse

# expose internals for the harness
$appJs = Join-Path $Site 'js\app.js'
$c = Get-Content $appJs -Raw -Encoding UTF8
$hook = @"
  g.__test = {
    refresh: function () { return loadAll().then(function () { renderAll(); }); },
    switchTab: switchTab,
    openCompose: openCompose,
    openRead: openRead,
    openPicker: openPicker,
    doExport: doExport,
    state: S
  };

  boot();
"@
$c = [regex]::Replace($c, 'boot\(\);\s*\}\)\(window\);', ($hook -replace '\$', '$$') + "`n})(window);")
if ($c -notmatch '__test') { throw 'hook injection failed' }
Set-Content $appJs -Value $c -Encoding UTF8 -NoNewline

Copy-Item (Join-Path $Root 'tools\seed.js') (Join-Path $Site 'seed.js') -Force

$html = Join-Path $Site 'index.html'
$h = Get-Content $html -Raw -Encoding UTF8
$h = $h.Replace('<script src="js/app.js"></script>', '<script src="js/app.js"></script>' + "`r`n" + '<script src="seed.js"></script>')
Set-Content $html -Value $h -Encoding UTF8 -NoNewline

Write-Host "site ready: $Site"
