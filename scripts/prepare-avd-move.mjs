import { existsSync, mkdirSync, readdirSync, lstatSync, realpathSync, readFileSync, writeFileSync, copyFileSync, statSync, statfsSync } from 'node:fs';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve, relative, sep, basename } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const source = join(homedir(), '.android', 'avd');
const destination = join(root, '.local', 'android-avd');
const manifestPath = join(root, '.local', 'android-avd-migration.json');
const storagePath = join(root, '.local', 'android-storage.json');
const canonical = value => resolve(value).toLowerCase();
const digest = async path => {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
};
function walk(directory) {
  const files = [];
  for (const item of readdirSync(directory)) {
    if (item.endsWith('.lock')) continue;
    const path = join(directory, item);
    const info = lstatSync(path);
    if (info.isSymbolicLink()) throw new Error('AVD contains a link. Preserve it and inspect before relocation.');
    if (info.isDirectory()) files.push(...walk(path));
    else if (info.isFile()) files.push({ path: relative(source, path), bytes: info.size });
  }
  return files;
}
if (!existsSync(source) || canonical(realpathSync(source)) !== canonical(source)) throw new Error('Source AVD directory is missing or redirected; no automatic transfer.');
if (!canonical(destination).startsWith(canonical(root) + sep)) throw new Error('Destination escaped workspace.');
let manifest;
if (existsSync(manifestPath)) {
  manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  if (canonical(manifest.source) !== canonical(source) || canonical(manifest.destination) !== canonical(destination) || manifest.stage !== 'copying') throw new Error('A previous migration already exists. Inspect its stage rather than overwrite data.');
} else {
  if (existsSync(destination) && readdirSync(destination).length) throw new Error('Destination is not empty. No files overwritten.');
  const files = walk(source);
  const totalBytes = files.reduce((sum, file) => sum + file.bytes, 0);
  const disk = statfsSync(root);
  if (Number(disk.bavail) * Number(disk.bsize) < totalBytes * 1.15) throw new Error('Destination disk has insufficient free space.');
  manifest = { version: 1, stage: 'copying', source, destination, totalBytes, createdAt: new Date().toISOString(), directories: readdirSync(source).filter(name => name.endsWith('.avd') && lstatSync(join(source, name)).isDirectory()), files };
  mkdirSync(destination, { recursive: true });
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
}
writeFileSync(storagePath, JSON.stringify({ version: 1, avdHome: destination, migrationPending: true, coldBootPending: true }, null, 2));
let copied = 0;
for (const [index, file] of manifest.files.entries()) {
  const original = resolve(source, file.path);
  const target = resolve(destination, file.path);
  if (!canonical(original).startsWith(canonical(source) + sep) || !canonical(target).startsWith(canonical(destination) + sep)) throw new Error('Invalid manifest path.');
  if (file.bytes >= 500_000_000) process.stdout.write(`Copying/verifying ${basename(file.path)} (${(file.bytes / 1073741824).toFixed(2)} GiB)...\n`);
  mkdirSync(resolve(target, '..'), { recursive: true });
  if (!file.sourceHash) {
    copyFileSync(original, target);
    const [before, after] = await Promise.all([digest(original), digest(target)]);
    if (before !== after || statSync(original).size !== file.bytes) throw new Error('Source changed or copied data did not match. C data was preserved.');
    file.sourceHash = before;
    file.destinationHash = after;
  } else if (await digest(target) !== file.destinationHash) throw new Error('A previously copied file changed. Do not overwrite it.');
  copied += file.bytes;
  if (index % 25 === 0 || index === manifest.files.length - 1) {
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
    process.stdout.write(`Verified ${index + 1}/${manifest.files.length} files, ${(copied / 1073741824).toFixed(2)} GiB.\n`);
  }
}
// Rewrite configuration only. Disk/snapshot binary bytes remain verified copies.
for (const file of manifest.files.filter(file => /\.(ini|txt|json|cfg)$/i.test(file.path))) {
  const target = join(destination, file.path);
  const before = readFileSync(target, 'utf8');
  let after = before;
  for (const old of [source + '\\..\\avd', source, source.replaceAll('\\', '/') + '/../avd', source.replaceAll('\\', '/')]) {
    after = after.split(old).join(old.includes('\\') ? destination : destination.replaceAll('\\', '/'));
  }
  if (!file.path.includes(sep) && file.path.endsWith('.ini')) after = after.replace(/^path\.rel=.*\r?\n?/gm, '');
  if (after !== before) { writeFileSync(target, after, 'utf8'); file.destinationHash = await digest(target); file.configurationRewritten = true; }
}
manifest.stage = 'prepared';
manifest.verifiedAt = new Date().toISOString();
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
process.stdout.write(`Prepared and verified ${(manifest.totalBytes / 1073741824).toFixed(2)} GiB on D. C source remains intact. Run FINISH-MOVE-AVD.cmd to finish outside the restricted tool session.\n`);
