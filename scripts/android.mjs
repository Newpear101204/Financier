import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { run, waitFor } from './local/process.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const localProperties = join(root, 'android', 'local.properties');
const sdkProperty = existsSync(localProperties) ? readFileSync(localProperties, 'utf8').match(/^sdk\.dir=(.+)$/m)?.[1]?.trim().replace(/\\([\\: ])/g, '$1') : undefined;
const sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT ?? sdkProperty ?? join(homedir(), 'AppData', 'Local', 'Android', 'Sdk');
const adb = join(sdk, 'platform-tools', 'adb.exe');
const emulator = join(sdk, 'emulator', 'emulator.exe');
const javaHome = process.env.FINANCIER_JAVA_HOME ?? (existsSync(join(sdk, '..', 'AndroidStudio', 'jbr', 'bin', 'java.exe')) ? join(sdk, '..', 'AndroidStudio', 'jbr') : process.env.JAVA_HOME);
const env = { ...process.env, ANDROID_HOME: sdk, ANDROID_USER_HOME: join(root, '.cache', 'android'), GRADLE_USER_HOME: join(root, '.cache', 'gradle') };
if (javaHome) env.JAVA_HOME = javaHome;
try {
  const storageFile = join(root, '.local', 'android-storage.json');
  const storage = existsSync(storageFile) ? JSON.parse(readFileSync(storageFile, 'utf8')) : undefined;
  if (storage?.migrationPending) throw new Error('AVD relocation is not finished. Close the emulator and run FINISH-MOVE-AVD.cmd before starting Android.');
  const avdHome = process.env.FINANCIER_AVD_HOME ?? storage?.avdHome ?? process.env.ANDROID_AVD_HOME ?? join(homedir(), '.android', 'avd');
  env.ANDROID_AVD_HOME = avdHome;
  if (!existsSync(adb)) throw new Error('Android SDK platform-tools not found. Open android/ in Android Studio and finish SDK setup.');
  const devices = async () => {
    const result = await run(adb, ['devices']);
    if (result.code !== 0) throw new Error('adb is unavailable. Check SDK installation and device permission.');
    return result.output.split(/\r?\n/).filter(line => /\sdevice$/.test(line)).map(line => line.split(/\s/)[0]);
  };
  let connected = await devices();
  if (!connected.length) {
    if (!existsSync(emulator)) throw new Error('Connect an Android phone with USB debugging or install the Android Emulator.');
    const avds = await run(emulator, ['-list-avds'], { env });
    const avd = avds.output.split(/\r?\n/).map(line => line.trim()).find(line => /^[a-zA-Z0-9_.-]+$/.test(line));
    if (!avd) throw new Error('No Android virtual device found. Create one in Android Studio Device Manager.');
    process.stdout.write(`Starting Android emulator ${avd}...\n`);
    // This is the user-facing app device, so its interactive display stays visible.
    const device = spawn(emulator, ['-avd', avd, ...(storage?.coldBootPending ? ['-no-snapshot-load'] : [])], { windowsHide: false, detached: true, stdio: 'ignore', env });
    device.on('error', () => process.stderr.write('Could not launch emulator. Start it in Android Studio instead.\n'));
    device.unref();
  }
  process.stdout.write('Building Android debug APK (first build may download Gradle/Kotlin libraries)...\n');
  const build = await run('cmd.exe', ['/d', '/c', 'gradlew.bat', '--no-daemon', '--no-configuration-cache', ':app:assembleDebug'], { cwd: join(root, 'android'), env, capture: false, timeout: 900_000 });
  if (build.code !== 0) throw new Error('Android build failed. Inspect Gradle output, then retry RUN-ANDROID.cmd. No app install was attempted.');
  await waitFor(async () => { connected = await devices(); return connected.length > 0; }, { timeout: 240_000 });
  const serial = process.env.FINANCIER_ANDROID_SERIAL ?? connected[0];
  const deviceArgs = ['-s', serial];
  await waitFor(async () => { const result = await run(adb, [...deviceArgs, 'shell', 'getprop', 'sys.boot_completed']); return result.output.trim() === '1'; }, { timeout: 240_000 });
  if (storage?.coldBootPending && !process.env.FINANCIER_AVD_HOME && serial.startsWith('emulator-')) {
    writeFileSync(storageFile, JSON.stringify({ ...storage, coldBootPending: false }, null, 2));
  }
  const reverse = await run(adb, [...deviceArgs, 'reverse', 'tcp:3000', 'tcp:3000']);
  if (reverse.code !== 0) throw new Error('Could not connect Android to local API with adb reverse.');
  const install = await run(adb, [...deviceArgs, 'install', '-r', join(root, 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk')], { timeout: 180_000 });
  if (install.code !== 0) throw new Error(`APK install failed. Existing app data was not removed.\n${install.output.trim()}`);
  const launch = await run(adb, [...deviceArgs, 'shell', 'am', 'start', '-n', 'com.financier.app/.MainActivity']);
  if (launch.code !== 0) throw new Error('App installed but could not launch. Open Financier from the device launcher.');
  process.stdout.write('Financier installed and opened. Register an email and get its OTP at http://127.0.0.1:8025\n');
} catch (error) { process.stderr.write(`${error instanceof Error ? error.message : 'Android setup failed.'}\n`); process.exitCode = 1; }
