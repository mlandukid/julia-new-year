# For Julia: a time-locked New Year page

A static site for GitHub Pages. Everything private (letter, annotations, videos, photos, countdown quotes) is encrypted, and the key cannot exist before midnight on 1 January 2027 in Germany.

## How the lock works

- A random AES-256 key encrypts every file in `private/`. The encrypted files live in `docs/vault/`.
- That key is **timelock encrypted** to a future round of the [drand](https://drand.love) randomness beacon (quicknet, one round every 3 seconds, run by the League of Entropy). The decryption key for a round is published by drand only when that moment arrives. Nobody can produce it earlier, including you.
- The page never reads the device clock for the lock. "Now" is the latest verified drand beacon. Changing the phone date, clearing cookies, editing localStorage or using dev tools changes nothing, because there is no flag to flip.
- Each countdown card (10 days to go ... 1 day to go) is encrypted to its own day, so tomorrow's card cannot be read today either.
- If the time source cannot be reached, the page stays locked (fail closed).
- Tests: `npm test` runs a full seal and unseal round trip against a throwaway chain: locked before the round, readable after, tampering detected.

Honest limits: security rests on drand's threshold network behaving honestly, and after the unlock time anyone with the link can read the page. Do not put `private/` in git.

## Quick start

```bash
npm install
npm run release     # builds docs/app.js and seals private/ into docs/vault/
npm run serve       # http://localhost:8080
```

### Test the real unlock before sending the link

```bash
npm run build && npm run seal -- --at 2026-12-18T10:00:00Z   # use a time 3 minutes from now, in UTC
npm run serve
```

Open it on your phone or laptop, watch it count down, then watch it open. Then run `npm run seal` with no arguments to seal for the real date, and commit.

## Editing content

All in `private/` (never committed):

| File | What |
| --- | --- |
| `main.html` | The sections after unlock: timeline, videos, tickets, credits, letter |
| `content.json` | Letter text and annotations. `[[id|text]]` marks an annotated line, `>> ` starts a block quote |
| `countdown.json` | The 10 daily cards. Fill in `quote` to replace the note under each song title |
| `media/` | Videos and photos. Keep clips short. Phones handle 720p well |

After any change: `npm run seal` and commit `docs/`.

## Deploy on GitHub Pages

1. Create a repo and push (the `.gitignore` already excludes `private/` and `node_modules/`).
2. Settings, Pages, Deploy from a branch, branch `main`, folder `/docs`.
3. Send her the `https://<you>.github.io/<repo>/` link.

## Structure

```
docs/            the public site (committed): index.html, style.css, app.js bundle, vault/ (ciphertext)
src/             app.js (flow), lock.js (drand clock + decrypt), compat.js, scene.js (sky, globe, counter), letter.js (annotations)
scripts/seal.mjs encryption step
test/            round trip tests
private/         plaintext source, NOT committed
```
