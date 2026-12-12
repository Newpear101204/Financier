$ErrorActionPreference = 'Stop'
$repoRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$metadata = Get-Content -LiteralPath (Join-Path $repoRoot '.local\gmail-setup.json') -Raw -Encoding UTF8 | ConvertFrom-Json
Write-Output ('Configure Gmail sender: ' + $metadata.sender)
Write-Output 'Enable Google 2-Step Verification and create an App Password named Financier first.'
Write-Output 'Enter only that App Password. Do not enter your main Google password.'
$securePassword = Read-Host 'App Password (hidden)' -AsSecureString
$pointer = [IntPtr]::Zero
$plain = $null
try {
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
    $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    # Secret travels over the child stdin pipe, never as a command-line argument or console output.
    $plain | & node (Join-Path $repoRoot 'scripts\configure-gmail.mjs')
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} finally {
    $plain = $null
    if ($pointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
    $securePassword.Dispose()
}
