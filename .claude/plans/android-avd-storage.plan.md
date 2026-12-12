# Android AVD relocation — AVD-001

Stage: relocation complete; first D cold boot pending. Owner: main AI. Updated: 2026-11-29.

## Completion and reporting-error recovery

User ran FINISH-MOVE-AVD.cmd in the normal Windows session. It completed configuration, source directory removal and storage activation, then failed at the final free-space report: `[Math]::Max(0, <Int64 difference>)` selected Int32 and rejected the reported value 7,384,383,488. This was an author bug in the reporting expression; CheckOnly had not exercised that post-cleanup expression.

Read-only reconciliation found manifest stage `configured`, storage migrationPending=false/coldBootPending=true, original C Medium_Phone.avd absent, D Medium_Phone.avd present. The helper's successful earlier steps establish its index/environment updates precede that failure. Main AI rehashed all 34 destination files against recorded final hashes: all match. It marked only the D manifest `completed` and stored a recovery note. The original before/after free-space counters were not saved, so no measured freed-byte field was fabricated. No additional C deletion, user-data recopy, registry update or emulator boot was performed during recovery.

Scoped correction in `scripts/finish-avd-move.ps1`: explicitly cast both Math.Max arguments to Int64. This prevents the >2 GiB overflow; no guards/removal targets changed. No new application/test execution was run for this bug correction; existing destination integrity/source absence observations are actual file evidence. User can now use START-LOCAL.cmd normally; rerunning the completed finish helper is a no-op. Actual first boot from D remains pending. This completion supersedes the earlier pending-user-step descriptions below, retained as transfer history.

## Goal and authority

User requested moving Android emulator data from C to D after a bounded read-only disk survey. Preserve the existing virtual phone/app data and make Financier's START-LOCAL continue using that phone on D. No financial database, npm cache, global Gradle cache, SDK installation, signing keys or other user files are in scope. User authorized this relocation and its necessary cleanup; no additional confirmation is needed. Runtime filesystem permissions allow agent writes only in the workspace, so final C cleanup/user environment update must be run in the user's normal Windows session rather than bypassing the sandbox.

## Source, destination and evidence

- Source AVD index: user profile `.android/avd/Medium_Phone_API_37.0.ini`; source data folder `.android/avd/Medium_Phone.avd`. Index currently points to the C data folder and contains a `path.rel` fallback.
- Source `.android` is 6.94 GiB; major files: RAM snapshot 4 GiB, userdata QCOW2 2.26 GiB, SD image 0.5 GiB. These are current sizes, not a proven historical disk delta.
- Destination: project `.local/android-avd` on D, currently absent; D free space observed 97.04 GiB.
- `adb devices` lists none; process lookup returned no running emulator/qemu. Source has an old `multiinstance.lock`, excluded from copied runtime data. Do not copy while a phone is running or delete active AVD files.
- SDK `qemu-img info` showed userdata/sdcard QCOW2 backing filenames are relative (`userdata-qemu.img`, `sdcard.img`), so copying their complete directory preserves backing chains without destructive rebasing. Generated hardware INI files still contain C paths and require targeted rewrites on the D copy. SDK system images already reside on D and are not moved.
- Current `scripts/android.mjs` hardcodes fallback AVD location to user profile in both list/start calls. Update to use one resolved AVD directory, prefer a managed project location over stale global AVD variables, and cold-boot once after relocation without wiping data.

## Plan and acceptance

1. Copy source into destination in the writable workspace. Exclude lock entries, reject reparse/symlink content. Verify each copied file SHA-256 and size; retain a private manifest with original/destination hashes. Block project Android launch during migration. C source remains intact during this phase.
2. Rewrite known AVD text paths/index only on D; remove obsolete `path.rel`. Keep all disk and snapshot files. Write managed storage config and a finish helper.
3. Finish helper in normal user session verifies resolved source/destination bounds, no emulator running, exact destination manifest hashes and unchanged source data. It updates user ANDROID_AVD_HOME and redirects the tiny original C index for already-open IDE sessions, then removes only verified `.avd` source data directories using native PowerShell LiteralPath operations. Never delete `.android` itself. Mark complete only after C source removal succeeds.
4. Verify emulator listing from D and actual boot/installed app where permissions permit. If native UI/process or outside-workspace permissions block execution, record it and provide one concrete finish entry point. Do not claim C space freed until cleanup is observed or user reports it.

Expected evidence: matching hashes for all copied regular files; relative QCOW backing chains preserved; launcher resolved path is D; cleanup helper guards against traversal/symlinks, running emulators and changed data. Repeat helper should be safe for already-completed or partly-cleaned state. No broad tests for a one-off transfer; syntax checks, manifest verification and emulator inspection are the relevant checks.

## Current progress and resume

Transfer preparation executed: `scripts/prepare-avd-move.mjs` copied and SHA-256 verified 34 regular files totaling 6.94 GiB. Lock entries were excluded. Every binary disk/snapshot remains byte-identical to its C original. Target INI/text configuration paths were rewritten on D, root index `path.rel` removed, and final destination hashes recorded. No C source file was edited/deleted. `.local/android-avd-migration.json` is at `prepared`; `.local/android-storage.json` points to the D AVD root with migrationPending/coldBootPending true.

`scripts/android.mjs` now consistently resolves managed AVD home for listing and launching; pending migration stops Android startup, and the first relocated emulator boot skips snapshot loading without wiping userdata. After successful boot it clears the one-time cold-boot marker. User-facing `FINISH-MOVE-AVD.cmd` invokes native PowerShell helper `scripts/finish-avd-move.ps1`. It validates exact resolved roots and all ancestor/reparse boundaries, rejects running emulator processes/untracked/changed files, hashes both copies before cleanup, keeps tiny old index backups on D, updates user AVD home and redirects C indices, then removes only manifest-approved direct `.avd` children with LiteralPath. It supports a non-mutating CheckOnly mode and resumes already-configured/partly-cleaned state; completed migration is a no-op. Source C cleanup cannot be executed by the agent under workspace-only writes; no permission bypass or claim of freed C space.

Observed checks: launcher Node syntax PASS; PowerShell parse PASS; native SDK emulator `-list-avds` with D AVD home returns `Medium_Phone_API_37.0`; SDK qemu-img on D reports the existing userdata image uncorrupted with a relative backing image resolving under D. No emulator was booted from the D copy yet, to preserve exact verification hashes for the finish step. PowerShell full CheckOnly validation PASSED: all 34 source/destination SHA-256 values and migration guards verified with no mutation. C source remains intact and its space has not been reclaimed by the agent.

Final author evaluation: accurate scope is a verified D copy plus prepared finalization, not a completed move/free-space claim. Completeness is bounded by the agent's C write restriction; the root finish CMD is the exact remaining action and does its own fresh checks. README and this plan give one concrete resume route; no need for a new emulator, reinstall or database reset. Transfer and QCOW checks substantiate preservation of bytes, while actual D boot and final source cleanup remain unobserved until the user runs the helper. No independent review or full integration result is fabricated. Next: in normal Windows, close any newly opened emulator and double-click FINISH-MOVE-AVD.cmd, observe completion/free-space report, then use START-LOCAL.cmd normally. If it fails, inspect manifest stage and the error; never delete either data tree manually.

No Git revision exists at initial project intake; changes remain local. Required public artifacts: modified Android launcher, prepare/finish helper scripts, root finish CMD, README and this plan. Required private artifacts: verified `.local/android-avd` data, `.local/android-avd-migration.json`, `.local/android-storage.json`. These stay excluded from Git; the plan itself does not transfer 7 GiB of emulator data.

Resume by reading this file and `.local/android-avd-migration.json` (once created), checking actual source/destination and running emulator state. Do not recopy over an AVD that has since been used or erase the source based on old evidence.
