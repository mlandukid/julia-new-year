// Time source and unlock logic.
// Nothing here trusts the device clock. "Now" is the latest verified drand beacon,
// and content can only be decrypted once drand publishes the beacon for its round.
import { HttpCachingChain, HttpChainClient, defaultChainOptions } from "drand-client";
import { timelockDecrypt, defaultChainInfo } from "tlock-js";
import { beaconOnly } from "./compat.js";

const { hash: CHAIN_HASH, public_key: PUBLIC_KEY, period: PERIOD } = defaultChainInfo;
const NODES = ["https://api.drand.sh", "https://api2.drand.sh", "https://api3.drand.sh", "https://drand.cloudflare.com"];
const opts = { ...defaultChainOptions, chainVerificationParams: { chainHash: CHAIN_HASH, publicKey: PUBLIC_KEY } };
const clients = NODES.map(n => new HttpChainClient(new HttpCachingChain(`${n}/${CHAIN_HASH}`, opts), opts));

async function firstOk(fn) {
  let err;
  for (const c of clients) { try { return await fn(c); } catch (e) { err = e; } }
  throw err;
}

export const PERIOD_S = PERIOD;
export const fetchLatestRound = () => firstOk(async c => (await c.latest()).round);
export const decryptTimelocked = async ct => (await firstOk(c => timelockDecrypt(ct, beaconOnly(c)))).toString("utf8");
export const decryptTimelockedBytes = ct => firstOk(c => timelockDecrypt(ct, beaconOnly(c)));

// A smooth clock driven by drand. Each beacon we see proves drand time is at least that
// round's start, so every poll gives a lower bound on (drand time - performance.now()).
// We keep the best (largest) bound. The countdown then runs on performance.now() and
// never jumps when a poll comes back. Unlocking still needs the real published beacon.
const GENESIS = defaultChainInfo.genesis_time;
const roundStartMs = r => (GENESIS + (r - 1) * PERIOD) * 1000;
export function createClock() {
  let latest = 0, offset = -Infinity;
  return {
    async sync() {
      const r = await fetchLatestRound(), seen = performance.now();
      latest = Math.max(latest, r);
      offset = Math.max(offset, roundStartMs(r) - seen);
      return latest;
    },
    get round() { return latest; },
    get ready() { return latest > 0; },
    secondsUntil(round) {
      if (!this.ready) return Infinity;
      return Math.max(0, (roundStartMs(round) - (performance.now() + offset)) / 1000);
    },
    reached(round) { return latest >= round; }
  };
}

// AES-GCM vault. Layout of each file: 12 byte IV, then ciphertext with tag.
export async function importKey(raw) {
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
}
export async function decryptFile(key, buf) {
  const b = new Uint8Array(buf);
  return crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(0, 12) }, key, b.slice(12));
}