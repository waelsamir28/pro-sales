# يشغّل desktop/selftest.mjs بحساب محلي مؤقت بصلاحيات مستخدم عادي (لا مسؤول)، كما يعمل التطبيق عند المستخدم.
# PostgreSQL يرفض العمل بصلاحيات المسؤول، وعامل windows-latest يعمل كمسؤول.
param(
  [Parameter(Mandatory = $true)][string]$Dir,
  [Parameter(Mandatory = $true)][string]$Repo,
  [string]$Packaged = "",
  [string]$Exe = "",
  [string[]]$WritablePaths = @()
)
$ErrorActionPreference = "Stop"
$user = "cyselftest"
try {
  Remove-Item -Recurse -Force $Dir -ErrorAction SilentlyContinue
  New-Item -ItemType Directory -Force -Path $Dir | Out-Null
  $plain = [guid]::NewGuid().ToString() + "Aa1!"
  $pw = ConvertTo-SecureString $plain -AsPlainText -Force
  Remove-LocalUser -Name $user -ErrorAction SilentlyContinue
  New-LocalUser -Name $user -Password $pw -PasswordNeverExpires -UserMayNotChangePassword | Out-Null
  icacls $Dir /grant "${user}:(OI)(CI)F" | Out-Null
  # المكتبة تُغيّر صلاحية تنفيذ ثنائيات PostgreSQL (chmod) قبل التشغيل، فنمنح الحساب تعديل مجلدات PostgreSQL فقط
  foreach ($p in $WritablePaths) { icacls $p /grant "${user}:(OI)(CI)M" /T | Out-Null }
  $node = (Get-Command node).Source
  $script = Join-Path $Repo "desktop\selftest.mjs"
  $childArgs = @($script, $Dir)
  if ($Packaged) { $childArgs += $Packaged; $childArgs += ('"' + $Exe + '"') }
  $cred = New-Object System.Management.Automation.PSCredential($user, $pw)
  # الملفات المؤقتة (ملف كلمة سر PostgreSQL) تُكتب في TEMP؛ نوجّهه لمجلد يملكه الحساب الجديد
  $env:TEMP = $Dir
  $env:TMP = $Dir
  $p = Start-Process -FilePath $node -ArgumentList $childArgs -WorkingDirectory $Repo -Credential $cred -PassThru `
    -RedirectStandardOutput "$Dir\stdout.txt" -RedirectStandardError "$Dir\stderr.txt" -WindowStyle Hidden
  # حد زمني: إن لم تنتهِ العملية نقتلها ونعرض السجلات بدل أن تعلق الخطوة
  $finished = $p.WaitForExit(900000)
  if (-not $finished) {
    Get-Process -Name "pro-sales","PRO SALES","PRO-SALES","electron","postgres","node" -ErrorAction SilentlyContinue | ForEach-Object { Write-Output ("hung process: " + $_.ProcessName + " " + $_.Id) }
    Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
  }
  $out = Get-Content "$Dir\stdout.txt" -Raw -ErrorAction SilentlyContinue
  $err = Get-Content "$Dir\stderr.txt" -Raw -ErrorAction SilentlyContinue
  Get-ChildItem -Recurse -Path "$Dir\logs" -Filter "*.log" -ErrorAction SilentlyContinue | ForEach-Object {
    Write-Output ("--- " + $_.FullName + " (tail)")
    Get-Content $_.FullName -Tail 15 -ErrorAction SilentlyContinue
  }
  Write-Output $out
  Write-Output $err
  if (-not $finished) { throw "Self-test did not exit within 15 minutes (killed)" }
  if ($p.ExitCode -ne 0) { throw "Self-test exited with code $($p.ExitCode). stderr: $err" }
} catch {
  $msg = ($_ | Out-String).Trim() -replace "`r?`n", " | "
  Write-Output "::error title=Windows self-test step failed::$msg"
  exit 1
} finally {
  Remove-LocalUser -Name $user -ErrorAction SilentlyContinue
}
