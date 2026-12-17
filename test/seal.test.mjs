// Round trip with a throwaway drand-style chain that we hold the secret key for,
// so the test can "publish" beacons itself. Proves: sealed before round = unreadable,
// after round = decrypts, and tampering is detected.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDecipheriv } from "node:crypto";
import { sha256 } from "@noble/hashes/sha256";
import { bls12_381 as bls } from "@noble/curves/bls12-381";
import tlock from "tlock-js";
import { seal, roundFor } from "../scripts/seal.mjs";
import { beaconOnly } from "../src/compat.js";

const sk = bls.utils.randomPrivateKey();
const skN = BigInt("0x" + Buffer.from(sk).toString("hex"));
const info = {
  public_key: Buffer.from(bls.G2.ProjectivePoint.BASE.multiply(skN).toRawBytes(true)).toString("hex"),
  period: 3, genesis_time: 1692803367, hash: "test", groupHash: "test",
  schemeID: "bls-unchained-g1-rfc9380", metadata: { beaconID: "test" }
};
const DST = "BLS_SIG_BLS12381G1_XMD:SHA-256_SSWU_RO_NUL_";
const beacon = round => {
  const id = new Uint8Array(8); new DataView(id.buffer).setBigUint64(0, BigInt(round));
  const sig = bls.G1.hashToCurve(sha256(id), { DST }).multiply(skN).toRawBytes(true);
  return { round, signature: Buffer.from(sig).toString("hex"), randomness: "" };
};
const clientAt = latest => ({
  options: { disableBeaconVerification: true, noCache: true },
  chain: () => ({ info: async () => info }),
  get: async r => { if (r > latest) throw new Error("not yet published"); return beacon(r); },
  latest: async () => beacon(latest)
});

const dir = mkdtempSync(join(tmpdir(), "seal-"));
const priv = join(dir, "private"), out = join(dir, "vault");
mkdirSync(join(priv, "media"), { recursive: true });
writeFileSync(join(priv, "main.html"), "<p>secret letter</p>");
writeFileSync(join(priv, "content.json"), '{"letter":["hi"]}');
writeFileSync(join(priv, "media", "a.mp4"), Buffer.alloc(5000, 7));
writeFileSync(join(priv, "countdown.json"), JSON.stringify([{ n: 2, artist: "A", work: "W", line: "L", quote: "" }]));

const unlockAt = Date.UTC(2027, 0, 1);
const sealed = await seal({ privateDir: priv, outDir: out, unlockAt, info, client: clientAt(1) });

test("round is never earlier than requested time", () => {
  const t = info.genesis_time * 1000 + 3000 * 1000 + 1;
  assert.ok(info.genesis_time * 1000 + (roundFor(t, info) - 1) * 3000 >= t);
});

test("no plaintext lands in the output", () => {
  const blob = readFileSync(join(out, "f0.bin"));
  assert.ok(!blob.includes("secret letter"));
});

test("key and card are locked before their round, open after", async () => {
  const before = clientAt(sealed.unlockRound - 1);
  await assert.rejects(tlock.timelockDecrypt(sealed.manifest.key, beaconOnly(before)));
  const after = clientAt(sealed.unlockRound);
  const key = await tlock.timelockDecrypt(sealed.manifest.key, beaconOnly(after));
  assert.deepEqual([...key], [...sealed.key]);
  const card = JSON.parse((await tlock.timelockDecrypt(sealed.manifest.days[0].ct, beaconOnly(after))).toString());
  assert.equal(card.n, 2);

  const dec = name => {
    const b = readFileSync(join(out, name));
    const d = createDecipheriv("aes-256-gcm", key, b.subarray(0, 12));
    d.setAuthTag(b.subarray(b.length - 16));
    return Buffer.concat([d.update(b.subarray(12, b.length - 16)), d.final()]);
  };
  const index = JSON.parse(dec("index.bin"));
  assert.equal(dec(index["main.html"]).toString(), "<p>secret letter</p>");
  assert.equal(dec(index["media/a.mp4"]).length, 5000);
});

test("tampered ciphertext is rejected", async () => {
  const key = sealed.key, b = Buffer.from(readFileSync(join(out, "f0.bin")));
  b[20] ^= 1;
  const d = createDecipheriv("aes-256-gcm", key, b.subarray(0, 12));
  d.setAuthTag(b.subarray(b.length - 16));
  assert.throws(() => Buffer.concat([d.update(b.subarray(12, b.length - 16)), d.final()]));
});
