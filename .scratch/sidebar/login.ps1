$ErrorActionPreference = "Stop"
$root = "C:\Users\lowzh\Desktop\projects\cloudy2"
$lines = Get-Content (Join-Path $root ".env.local")
function Get-EnvValue([string]$name) {
  $line = $lines | Where-Object { $_ -match "^$name=" } | Select-Object -First 1
  if (-not $line) { return "" }
  return $line.Substring($name.Length + 1).Trim()
}

$secret = Get-EnvValue "ADMIN_INITIAL_PASSWORD"
if ([string]::IsNullOrWhiteSpace($secret)) { Write-Output "NO_SECRET"; exit 1 }

$base = if ($env:C2_BASE) { $env:C2_BASE } else { "http://localhost:3000" }
$session = $null
$csrf = Invoke-WebRequest -Uri "$base/api/auth/csrf" -SessionVariable session -UseBasicParsing -TimeoutSec 40
$token = ($csrf.Content | ConvertFrom-Json).csrfToken

$form = @{
  csrfToken   = $token
  callbackUrl = "$base/dashboard"
  json        = "true"
  mode        = "admin"
  phone       = ""
  secret      = $secret
}
try {
  $null = Invoke-WebRequest -Uri "$base/api/auth/callback/credentials" -Method Post -WebSession $session -Body $form -UseBasicParsing -TimeoutSec 60
} catch {
  Write-Output "CALLBACK_ERR: $($_.Exception.Message)"
}

$check = Invoke-WebRequest -Uri "$base/api/auth/session" -WebSession $session -UseBasicParsing -TimeoutSec 40
$user = ($check.Content | ConvertFrom-Json).user
Write-Output "SESSION_ROLE: $($user.role) NAME: $($user.name)"

# Warm the dev server's on-demand compile for every route the shots visit.
foreach ($route in @("/dashboard", "/contacts", "/my-events")) {
  try {
    $null = Invoke-WebRequest -Uri "$base$route" -WebSession $session -UseBasicParsing -TimeoutSec 180
    Write-Output "WARMED: $route"
  } catch {
    Write-Output "WARM_FAIL: $route $($_.Exception.Message)"
  }
}

$cookies = $session.Cookies.GetCookies($base) | ForEach-Object { "$($_.Name)=$($_.Value)" }
Write-Output "COOKIE_NAMES: $($cookies.Count)"
# The session token goes to the OS temp dir, never into the repo (`.scratch/` is
# untracked by convention, not by .gitignore — keep secrets out of it).
$outDir = Join-Path $env:TEMP "c2-sidebar-shots"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$payload = @{
  name  = [string]$user.name
  role  = [string]$user.role
  phone = [string]$user.phone
  cookies = @($cookies)
} | ConvertTo-Json -Depth 4
Set-Content -Path (Join-Path $outDir "session.json") -Value $payload -Encoding utf8
Write-Output "WROTE_SESSION_JSON"
