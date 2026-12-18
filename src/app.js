import { createClock, PERIOD_S, decryptTimelocked, decryptTimelockedBytes, importKey, decryptFile } from "./lock.js";
import { celebrate, tickKnown, initGlobe } from "./scene.js";
import { buildLetter } from "./letter.js";
import { setupVideos } from "./media.js";

const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2, "0");
const fmtTZ = tz => new Date().toLocaleTimeString("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", second: "2-digit" });
const MIME = { mp4: "video/mp4", jpg: "image/jpeg", json: "application/json" };

const clock = createClock();
let manifest, opened = false, ready = false;
const shownDays = new Set();

async function boot() {
  manifest = await (await fetch("vault/manifest.json", { cache: "no-store" })).json();
  await poll();
  setInterval(poll, PERIOD_S * 1000);
  requestAnimationFrame(loop);
}

async function poll() {
  try {
    await clock.sync();
    $("status").textContent = "";
  } catch {
    // Fail closed: if the time source is unreachable, nothing unlocks.
    $("status").textContent = "Waiting for the time beacon. Check your connection.";
    return;
  }
  for (const day of manifest.days) {
    if (clock.reached(day.round) && !shownDays.has(day.n)) {
      shownDays.add(day.n);
      try { day.card = JSON.parse(await decryptTimelocked(day.ct)); renderDays(); } catch { shownDays.delete(day.n); }
    }
  }
  if (clock.reached(manifest.unlockRound) && !ready) { ready = true; readyToOpen(); }
}

function renderDays() {
  const open = manifest.days.filter(d => d.card).sort((a, b) => a.n - b.n);
  if (!open.length) return;
  const cur = open[0], c = cur.card, box = $("daycard");
  box.hidden = false;
  box.replaceChildren();
  const small = document.createElement("small"); small.textContent = `${cur.n} ${cur.n === 1 ? "day" : "days"} to go`;
  const num = document.createElement("div"); num.className = "dn"; num.textContent = cur.n;
  const b = document.createElement("b"); b.textContent = `${c.artist} · ${c.work}`;
  const p = document.createElement("p"); p.textContent = c.quote || c.line;
  box.append(small, num, b, p);
  $("past").textContent = open.length > 1 ? "Earlier: " + open.slice(1).map(d => `${d.n} ${d.card.work}`).join(" · ") : "";
}

let lastKey = "";
function render() {
  if (!clock.ready) return;
  const t = ready ? 0 : Math.ceil(clock.secondsUntil(manifest.unlockRound));
  const key = t + "|" + new Date().getSeconds();
  if (key === lastKey) return;   // touch the DOM only when something visibly changes
  lastKey = key;
  $("c1").textContent = fmtTZ("Europe/Berlin");
  $("c2").textContent = fmtTZ("Africa/Johannesburg");
  if (ready) return;
  $("d").textContent = Math.floor(t / 86400);
  $("h").textContent = pad(Math.floor(t % 86400 / 3600));
  $("m").textContent = pad(Math.floor(t % 3600 / 60));
  $("s").textContent = pad(t % 60);
}
function loop() { render(); requestAnimationFrame(loop); }

function readyToOpen() {
  document.querySelector("#lock h1").innerHTML = "It’s <em>time</em>";
  document.querySelectorAll("#lock .cd, #lock .sub, #daycard, #past").forEach(e => e.classList.add("hide"));
  $("open").classList.remove("hide");
  celebrate();
}

$("open").addEventListener("click", async () => {
  if (opened || !ready) return;
  opened = true;
  $("open").disabled = true; $("open").textContent = "Opening...";
  try { await openVault(); } catch (e) { opened = false; $("open").disabled = false; $("open").textContent = "Try again"; console.error(e); }
});

async function openVault() {
  const key = await importKey(await decryptTimelockedBytes(manifest.key));
  const get = async name => decryptFile(key, await (await fetch("vault/" + name)).arrayBuffer());
  const index = JSON.parse(new TextDecoder().decode(await get(manifest.index)));
  const html = new TextDecoder().decode(await get(index["main.html"]));
  const content = JSON.parse(new TextDecoder().decode(await get(index["content.json"])));

  $("lock").classList.add("hide");
  const main = $("main");
  main.innerHTML = html;           // trusted: sealed by us at build time
  main.classList.remove("hide");

  // Media is decrypted lazily, just before it scrolls into view.
  const lazy = new IntersectionObserver(es => es.forEach(async e => {
    if (!e.isIntersecting) return;
    lazy.unobserve(e.target);
    const el = e.target, name = el.dataset.src;
    const buf = await get(index[name]);
    el.src = URL.createObjectURL(new Blob([buf], { type: MIME[name.split(".").pop()] }));
  }), { rootMargin: "600px" });
  main.querySelectorAll("[data-src]").forEach(el => lazy.observe(el));

  const reveal = new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add("on"); e.target.querySelectorAll("video").forEach(v => v.play().catch(() => {})); }
    else e.target.querySelectorAll("video").forEach(v => v.pause());
  }), { threshold: .15 });
  main.querySelectorAll(".rv").forEach(el => reveal.observe(el));
  setupVideos(main);

  buildLetter(content, celebrate);
  tickKnown(); setInterval(tickKnown, 1000); initGlobe();
  scrollTo(0, 0); celebrate();
}

boot().catch(() => { $("status").textContent = "Could not load. Please refresh."; });