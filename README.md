# Machine AI cartridge catalog

The catalog that [`machineai-activation`](https://github.com/revhappy/MachineActivationSDK)
reads by default. `machine pull` and `machine search` fetch
`https://revhappy.github.io/catalog/catalog.json` unless you pass `--catalog`.

```bash
npm i -g machineai-activation

machine search qwen                 # browse
machine pull qwen2.5-0.5b-instruct  # download, sha256-verify, unpack
machine list                        # what's cached locally
```

Then point the SDK at it:

```ts
import { createMachine } from 'machineai-activation';
import { createNodeCartridgeResolver } from 'machineai-activation/node';

const machine = createMachine({
  runtimes: [yourRuntimeAdapter],
  cartridgeResolver: createNodeCartridgeResolver(),
});
const model = machine.model({ cartridge: 'qwen2.5-0.5b-instruct' });
```

## What's in here

| File | Purpose |
|---|---|
| `catalog.json` | The catalog itself. Served by GitHub Pages. |
| `scripts/add-cartridge.js` | Adds/updates an entry from a packed `.mcart`, computing size + sha256 for you. |

## Why the weights aren't in this repo

Cartridges are hundreds of megabytes to several gigabytes. Git has a hard 100 MB
per-file limit, so **`.mcart` files ship as GitHub Release assets** (2 GB each)
and `catalog.json` only carries the URL, the byte count, and the sha256.

That split is deliberate beyond the size limit: the catalog stays small enough to
fetch on every `machine search`, diff in a pull request, and review by hand —
while the bytes it points at are content-addressed and verified on download. A
tampered or truncated `.mcart` fails the hash check and `machine pull` exits
non-zero without writing to the cache.

## Adding a cartridge

1. Build it: `machine init ./my-cartridge`, drop your GGUF in `weights/`, edit
   `manifest.json`, then `machine pack ./my-cartridge --out my-cartridge-1.0.0.mcart`.
   Pack rehashes the weights, so you don't hand-write hashes.
2. Sanity-check it on your own hardware: `machine doctor ./weights/model.gguf --run`.
   If it doesn't run for you it won't run for anyone else.
3. Cut a release tagged `<id>-<version>` and upload the `.mcart` as an asset.
4. `node scripts/add-cartridge.js <path-to.mcart> <download-url>` and commit the
   `catalog.json` change.

## Format

`catalog.json` is a `Catalog`: `schemaVersion`, `updatedAt`, and `entries[]`. Each
entry carries enough metadata to render a picker without downloading anything —
plus the embedded cartridge `manifest`, so a client knows the model's context
window, modalities and capabilities before spending a byte on it.

The schema lives in
[`src/catalog/`](https://github.com/revhappy/MachineActivationSDK/tree/master/src/catalog)
and is validated by `parseCatalog()`. Entries that don't parse are rejected
wholesale rather than partially loaded.

## License

Catalog metadata in this repo is MIT. **Each cartridge keeps the license of the
model it wraps** — recorded in the entry's `license` field and in the cartridge
manifest. `qwen2.5-0.5b-instruct` is Apache-2.0, from
[Qwen/Qwen2.5-0.5B-Instruct](https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct).
Check the field before you redistribute.
