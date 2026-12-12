param([switch]$CheckOnly)
$ErrorActionPreference = 'Stop'
if ($CheckOnly) { $ProgressPreference = 'SilentlyContinue' }
$repoRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$manifestPath = Join-Path $repoRoot '.local\android-avd-migration.json'
$storagePath = Join-Path $repoRoot '.local\android-storage.json'
$utf8 = New-Object Text.UTF8Encoding($false)

function Assert-SamePath([string]$actual, [string]$expected) {
    if (-not [IO.Path]::GetFullPath($actual).Equals([IO.Path]::GetFullPath($expected), [StringComparison]::OrdinalIgnoreCase)) {
        throw 'Migration path does not match the approved source/destination. Nothing was deleted.'
    }
}
function Safe-ChildPath([string]$parent, [string]$child) {
    $base = [IO.Path]::GetFullPath($parent).TrimEnd('\') + '\'
    $path = [IO.Path]::GetFullPath((Join-Path $parent $child))
    if (-not $path.StartsWith($base, [StringComparison]::OrdinalIgnoreCase)) { throw 'Unsafe migration child path.' }
    return $path
}
function Assert-NoAncestorLinks([string]$path) {
    $item = New-Object IO.DirectoryInfo($path)
    while ($null -ne $item) {
        if (($item.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'A source/destination ancestor is a link. Nothing was deleted.' }
        $item = $item.Parent
    }
}
function Assert-EmulatorStopped {
    $running = @(Get-Process -Name 'emulator', 'qemu-system-*' -ErrorAction SilentlyContinue)
    if ($running.Count -gt 0) { throw 'Close all Android emulator windows, wait for them to exit, then run FINISH-MOVE-AVD again. Data has not been reset.' }
}
function Get-Sha256([string]$path) {
    $stream = [IO.File]::OpenRead($path)
    $hash = [Security.Cryptography.SHA256]::Create()
    try { return ([BitConverter]::ToString($hash.ComputeHash($stream))).Replace('-', '').ToLowerInvariant() }
    finally { $stream.Dispose(); $hash.Dispose() }
}
function Save-Json([string]$path, $value) {
    [IO.File]::WriteAllText($path, ($value | ConvertTo-Json -Depth 12), $utf8)
}

try {
    $manifest = Get-Content -LiteralPath $manifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
    $source = [IO.Path]::GetFullPath((Join-Path ([Environment]::GetFolderPath('UserProfile')) '.android\avd'))
    $destination = [IO.Path]::GetFullPath((Join-Path $repoRoot '.local\android-avd'))
    Assert-SamePath $manifest.source $source
    Assert-SamePath $manifest.destination $destination
    if ($manifest.stage -eq 'completed') { Write-Output 'AVD relocation is already complete. No files were removed.'; exit 0 }
    if ($manifest.stage -notin @('prepared', 'configured')) { throw 'Copy verification is not complete. Keep both directories; no cleanup performed.' }
    Assert-EmulatorStopped
    Assert-NoAncestorLinks $source
    Assert-NoAncestorLinks $destination
    foreach ($parent in @($source, $destination)) {
        $links = @(Get-ChildItem -LiteralPath $parent -Recurse -Force | Where-Object { ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0 })
        if ($links.Count -gt 0) { throw 'AVD contains links. Cleanup refused to protect other directories.' }
    }
    $expected = New-Object 'Collections.Generic.HashSet[string]' ([StringComparer]::OrdinalIgnoreCase)
    foreach ($file in $manifest.files) { [void]$expected.Add($file.path) }
    foreach ($file in Get-ChildItem -LiteralPath $source -Recurse -File -Force) {
        $relativeName = $file.FullName.Substring($source.TrimEnd('\').Length + 1)
        if ($relativeName -match '(^|[\\/])[^\\/]*\.lock([\\/]|$)') { continue }
        if (-not $expected.Contains($relativeName)) { throw 'New source files appeared after copying. Keep the source; synchronize before cleanup.' }
    }
    $files = @($manifest.files)
    for ($index = 0; $index -lt $files.Count; $index++) {
        $file = $files[$index]
        Write-Progress -Activity 'Verifying the complete AVD copy before C cleanup' -Status $file.path -PercentComplete ([int](100 * $index / $files.Count))
        $newFile = Safe-ChildPath $destination $file.path
        $oldFile = Safe-ChildPath $source $file.path
        if (-not (Test-Path -LiteralPath $newFile -PathType Leaf)) { throw 'A destination file is missing. C data was preserved.' }
        if ((Get-Sha256 $newFile) -ne $file.destinationHash) { throw 'Destination data changed since verification. C data was preserved.' }
        if (Test-Path -LiteralPath $oldFile -PathType Leaf) {
            $oldHash = Get-Sha256 $oldFile
            $isIndex = ([IO.Path]::GetDirectoryName($file.path) -eq '') -and $file.path.EndsWith('.ini')
            if ($oldHash -ne $file.sourceHash -and -not ($isIndex -and $oldHash -eq $file.destinationHash)) { throw 'Source data changed after copying. C data was preserved.' }
        } elseif ($manifest.stage -ne 'configured') { throw 'A source file disappeared before cleanup. Inspect both copies first.' }
    }
    Write-Progress -Activity 'Verifying the complete AVD copy before C cleanup' -Completed
    if ($CheckOnly) { Write-Output ('Verified {0} files and all migration guards. No configuration or source files changed.' -f $files.Count); exit 0 }

    # Save the old tiny index files on D before redirecting existing IDE sessions.
    $backup = Join-Path $repoRoot '.local\avd-index-backups'
    [void][IO.Directory]::CreateDirectory($backup)
    foreach ($file in $files | Where-Object { ([IO.Path]::GetDirectoryName($_.path) -eq '') -and $_.path.EndsWith('.ini') }) {
        $oldIndex = Safe-ChildPath $source $file.path
        $newIndex = Safe-ChildPath $destination $file.path
        $savedIndex = Safe-ChildPath $backup $file.path
        if ((Test-Path -LiteralPath $oldIndex) -and -not (Test-Path -LiteralPath $savedIndex)) { Copy-Item -LiteralPath $oldIndex -Destination $savedIndex }
        [IO.File]::WriteAllText($oldIndex, [IO.File]::ReadAllText($newIndex), $utf8)
    }
    [Environment]::SetEnvironmentVariable('ANDROID_AVD_HOME', $destination, 'User')
    $env:ANDROID_AVD_HOME = $destination
    $manifest.stage = 'configured'
    Save-Json $manifestPath $manifest
    Assert-EmulatorStopped
    $drive = New-Object IO.DriveInfo([IO.Path]::GetPathRoot($source))
    $before = $drive.AvailableFreeSpace
    foreach ($name in $manifest.directories) {
        if ([IO.Path]::GetFileName($name) -ne $name -or -not $name.EndsWith('.avd')) { throw 'Unexpected source directory name; cleanup stopped.' }
        $oldDirectory = Safe-ChildPath $source $name
        $newDirectory = Safe-ChildPath $destination $name
        Assert-SamePath ([IO.Directory]::GetParent($oldDirectory).FullName) $source
        Assert-SamePath ([IO.Directory]::GetParent($newDirectory).FullName) $destination
        if (-not (Test-Path -LiteralPath $newDirectory -PathType Container)) { throw 'Verified destination directory is missing.' }
        if (Test-Path -LiteralPath $oldDirectory) {
            Assert-NoAncestorLinks $oldDirectory
            # Only the verified direct .avd child is removed. Never remove .android or its ADB/signing keys.
            Remove-Item -LiteralPath $oldDirectory -Recurse -Force
        }
    }
    $storage = Get-Content -LiteralPath $storagePath -Raw -Encoding UTF8 | ConvertFrom-Json
    Assert-SamePath $storage.avdHome $destination
    $storage.migrationPending = $false
    $storage.coldBootPending = $true
    Save-Json $storagePath $storage
    $manifest.stage = 'completed'
    $manifest | Add-Member -NotePropertyName completedAt -NotePropertyValue ([DateTime]::UtcNow.ToString('o')) -Force
    $manifest | Add-Member -NotePropertyName observedFreedBytes -NotePropertyValue ([Math]::Max([long]0, [long]($drive.AvailableFreeSpace - $before))) -Force
    Save-Json $manifestPath $manifest
    Write-Output ('AVD moved to: ' + $destination)
    Write-Output ('Source AVD data removed from C; observed free-space increase: {0:N2} GiB.' -f ($manifest.observedFreedBytes / 1GB))
    Write-Output 'Next: use START-LOCAL.cmd as usual. The first relocated boot is a cold boot; app data is preserved.'
    Write-Output 'Restart Android Studio to inherit the new user environment. Its old C index also redirects to D.'
} catch {
    Write-Error $_.Exception.Message -ErrorAction Continue
    Write-Output 'Migration not marked complete. Do not manually delete either data copy; inspect the error and retry safely.'
    exit 1
}
