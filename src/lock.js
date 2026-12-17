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

// A clock driven by drand rounds. secondsUntil() interpolates between polls.
export function createClock() {
  let base = null;
  return {
    async sync() { base = { round: await fetchLatestRound(), at: performance.now() }; return base.round; },
    get round() { return base ? base.round : 0; },
    get ready() { return base !== null; },
    secondsUntil(round) {
      if (!base) return Infinity;
      return Math.max(0, (round - base.round) * PERIOD - (performance.now() - base.at) / 1000);
    },
    reached(round) { return base !== null && base.round >= round; }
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
