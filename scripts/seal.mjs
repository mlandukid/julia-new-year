// Seals everything in private/ into docs/vault/.
//   node scripts/seal.mjs                    -> unlocks 1 Jan 2027 00:00 in Germany
//   node scripts/seal.mjs --at 2026-12-18T10:00:00Z   -> test build with another unlock time
//
// How it works: one random AES-256-GCM key encrypts every file. That key is then
// timelock-encrypted (tlock / drand quicknet) to a future drand round. Nobody can
// derive the key before drand publishes that round, so there is nothing to bypass.
// Each countdown card is timelock-encrypted separately to its own day.
import { createCipheriv, randomBytes } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync, mkdirSync, rmSync, existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { join, dirname } from "node:path";
import tlock from "tlock-js";

const { timelockEncrypt, defaultChainInfo, Buffer } = tlock;
const DAY_MS = 86400000;
export const DEFAULT_UNLOCK = Date.parse("2026-12-31T23:00:00Z"); // midnight 1 Jan 2027, Germany (CET)

// First round whose beacon time is at or after t. Never unlocks early.
export const roundFor = (t, info) => Math.ceil((t - info.genesis_time * 1000) / (info.period * 1000)) + 1;

const aesSeal = (key, data) => {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key, iv);
  return Buffer.concat([iv, c.update(data), c.final(), c.getAuthTag()]);
};

export async function seal({ privateDir, outDir, unlockAt = DEFAULT_UNLOCK, info = defaultChainInfo, client }) {
  client ??= { chain: () => ({ info: async () => info }) };
  const read = p => readFileSync(join(privateDir, p));
  const files = { "main.html": read("main.html"), "content.json": read("content.json") };
  const mediaDir = join(privateDir, "media");
  if (existsSync(mediaDir)) for (const f of readdirSync(mediaDir)) files["media/" + f] = read("media/" + f);

  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });

  const key = randomBytes(32), index = {};
  Object.keys(files).forEach((name, i) => {
    index[name] = `f${i}.bin`;
    writeFileSync(join(outDir, index[name]), aesSeal(key, files[name]));
  });
  writeFileSync(join(outDir, "index.bin"), aesSeal(key, Buffer.from(JSON.stringify(index))));

  const unlockRound = roundFor(unlockAt, info);
  const days = [];
  for (const card of JSON.parse(read("countdown.json").toString())) {
    const round = roundFor(unlockAt - card.n * DAY_MS, info);
    days.push({ n: card.n, round, ct: await timelockEncrypt(round, Buffer.from(JSON.stringify(card)), client) });
  }
  const manifest = {
    v: 1, chain: info.hash, unlockRound, index: "index.bin",
    key: await timelockEncrypt(unlockRound, Buffer.from(key), client),
    days: days.sort((a, b) => b.n - a.n)
  };
  writeFileSync(join(outDir, "manifest.json"), JSON.stringify(manifest));
  return { manifest, key, unlockRound };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const at = process.argv.indexOf("--at");
  const unlockAt = at > 0 ? Date.parse(process.argv[at + 1]) : DEFAULT_UNLOCK;
  if (Number.isNaN(unlockAt)) throw new Error("Bad --at value, use an ISO date like 2026-12-31T23:00:00Z");
  const { unlockRound } = await seal({ privateDir: join(root, "private"), outDir: join(root, "docs/vault"), unlockAt });
  console.log(`Sealed. Unlocks at ${new Date(unlockAt).toISOString()} (drand round ${unlockRound}).`);
  console.log("Commit docs/ only. Never commit private/.");
}
