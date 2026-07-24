#!/usr/bin/env node
// Add or update a catalog entry from a packed .mcart.
//
//   node scripts/add-cartridge.js <path-to.mcart> <download-url>
//
// Reads the manifest out of the archive, computes the archive's size and
// sha256, and merges an entry into catalog.json. Hand-writing hashes is how
// catalogs end up serving files nobody can verify, so this never asks you to.
//
// Zero dependencies: reads the zip central directory directly.

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');

const CATALOG = path.join(__dirname, '..', 'catalog.json');

function fail(message) {
  console.error(`add-cartridge: ${message}`);
  process.exit(1);
}

/** Pull one file out of a zip by name, without a zip library. */
function readFileFromZip(zipBuffer, wantedName) {
  // Locate the End of Central Directory record (scan back from the tail; the
  // comment field is almost always empty, so this is a short scan).
  let eocd = -1;
  for (let i = zipBuffer.length - 22; i >= 0 && i > zipBuffer.length - 65_557; i -= 1) {
    if (zipBuffer.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) fail('not a zip file (no end-of-central-directory record)');

  const entryCount = zipBuffer.readUInt16LE(eocd + 10);
  let offset = zipBuffer.readUInt32LE(eocd + 16);

  for (let i = 0; i < entryCount; i += 1) {
    if (zipBuffer.readUInt32LE(offset) !== 0x02014b50) {
      fail('corrupt central directory');
    }
    const method = zipBuffer.readUInt16LE(offset + 10);
    const compressedSize = zipBuffer.readUInt32LE(offset + 20);
    const nameLength = zipBuffer.readUInt16LE(offset + 28);
    const extraLength = zipBuffer.readUInt16LE(offset + 30);
    const commentLength = zipBuffer.readUInt16LE(offset + 32);
    const localOffset = zipBuffer.readUInt32LE(offset + 42);
    const name = zipBuffer.toString('utf8', offset + 46, offset + 46 + nameLength);

    if (name === wantedName) {
      const localNameLength = zipBuffer.readUInt16LE(localOffset + 26);
      const localExtraLength = zipBuffer.readUInt16LE(localOffset + 28);
      const dataStart = localOffset + 30 + localNameLength + localExtraLength;
      const data = zipBuffer.subarray(dataStart, dataStart + compressedSize);
      if (method === 0) return data;
      if (method === 8) return zlib.inflateRawSync(data);
      fail(`unsupported zip compression method ${method} for ${name}`);
    }

    offset += 46 + nameLength + extraLength + commentLength;
  }

  fail(`${wantedName} not found inside the archive`);
}

function main() {
  const [mcartPath, downloadUrl] = process.argv.slice(2);
  if (!mcartPath || !downloadUrl) {
    fail('usage: node scripts/add-cartridge.js <path-to.mcart> <download-url>');
  }
  if (!fs.existsSync(mcartPath)) fail(`no such file: ${mcartPath}`);

  const archive = fs.readFileSync(mcartPath);
  const manifest = JSON.parse(readFileFromZip(archive, 'manifest.json').toString('utf8'));
  const sha256 = crypto.createHash('sha256').update(archive).digest('hex');

  const entry = {
    id: manifest.id,
    version: manifest.version,
    name: manifest.name,
    description: manifest.description,
    author: manifest.author,
    license: manifest.license,
    tags: [],
    categories: ['text'],
    downloadUrl,
    downloadSizeBytes: archive.length,
    sha256,
    publishedAt: new Date().toISOString(),
    manifest,
  };

  const catalog = fs.existsSync(CATALOG)
    ? JSON.parse(fs.readFileSync(CATALOG, 'utf8'))
    : { schemaVersion: '1.0.0', entries: [] };

  const existing = catalog.entries.findIndex(
    (e) => e.id === entry.id && e.version === entry.version,
  );
  if (existing >= 0) {
    // Preserve curation that isn't derivable from the archive.
    const prev = catalog.entries[existing];
    entry.tags = prev.tags ?? entry.tags;
    entry.categories = prev.categories ?? entry.categories;
    entry.publishedAt = prev.publishedAt ?? entry.publishedAt;
    if (prev.featured) entry.featured = true;
    catalog.entries[existing] = entry;
  } else {
    catalog.entries.push(entry);
  }

  catalog.updatedAt = new Date().toISOString();
  fs.writeFileSync(CATALOG, `${JSON.stringify(catalog, null, 2)}\n`);

  console.log(
    `${existing >= 0 ? 'updated' : 'added'} ${entry.id}@${entry.version}\n` +
      `  size:   ${(entry.downloadSizeBytes / 1e6).toFixed(1)} MB\n` +
      `  sha256: ${entry.sha256}\n` +
      `  url:    ${entry.downloadUrl}`,
  );
}

main();
