const $ = id => document.getElementById(id);
export function buildLetter(data, onAllFound) {
  const L = $("letter"), card = $("ann"), hint = $("hint"), found = new Set();
  const eggs = Object.values(data.ann).filter(a => a.tag === "Easter egg").length;
  const upd = () => { hint.textContent = `Tap or hover the highlights. Easter eggs found: ${found.size}/${eggs} · Genius IQ +${found.size * 10}`; if (found.size === eggs && onAllFound) onAllFound(); };
  upd();
  data.letter.forEach(t => {
    const isQ = t.startsWith(">> ");
    const el = document.createElement(isQ ? "blockquote" : "p");
    (isQ ? t.slice(3) : t).split(/(\[\[[a-z0-9]+\|.+?\]\])/).forEach(part => {
      const m = part.match(/^\[\[([a-z0-9]+)\|(.+)\]\]$/);
      if (!m) { if (part) el.appendChild(document.createTextNode(part)); return; }
      const mk = document.createElement("mark");
      mk.className = "an"; mk.tabIndex = 0; mk.dataset.a = m[1]; mk.textContent = m[2];
      el.appendChild(mk);
    });
    L.appendChild(el);
  });
  const s = document.createElement("p"); s.className = "sign"; s.textContent = data.signature; L.appendChild(s);

  let cur = null, timer;
  const show = mk => {
    clearTimeout(timer); cur = mk;
    const a = data.ann[mk.dataset.a];
    card.replaceChildren();
    const tag = document.createElement("small"); tag.textContent = a.tag;
    const p = document.createElement("p"); p.textContent = a.text;
    card.append(tag, p);
    if (a.src) {
      const l = document.createElement("a");
      l.href = a.src[1]; l.target = "_blank"; l.rel = "noopener"; l.textContent = "Source: " + a.src[0];
      card.append(l);
    }
    const by = document.createElement("em"); by.textContent = "Annotated by Loyiso"; card.append(by);
    card.hidden = false;
    const r = mk.getBoundingClientRect(), w = card.offsetWidth, h = card.offsetHeight;
    card.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + "px";
    card.style.top = (r.bottom + h + 16 < innerHeight ? r.bottom + 10 : Math.max(8, r.top - h - 10)) + "px";
    if (a.tag === "Easter egg") { found.add(mk.dataset.a); upd(); }
  };
  const hide = () => { timer = setTimeout(() => { card.hidden = true; cur = null; }, 180); };
  const canHover = matchMedia("(hover:hover)");
  L.addEventListener("mouseover", e => { const mk = e.target.closest("mark.an"); if (mk && canHover.matches) show(mk); });
  L.addEventListener("mouseout", e => { if (e.target.closest("mark.an")) hide(); });
  card.addEventListener("mouseenter", () => clearTimeout(timer));
  card.addEventListener("mouseleave", hide);
  L.addEventListener("click", e => { const mk = e.target.closest("mark.an"); if (mk) { (cur === mk && !card.hidden) ? (card.hidden = true) : show(mk); } });
  L.addEventListener("keydown", e => { const mk = e.target.closest("mark.an"); if (e.key === "Enter" && mk) show(mk); if (e.key === "Escape") card.hidden = true; });
  document.addEventListener("click", e => { if (!e.target.closest("mark.an, #ann")) card.hidden = true; });
  addEventListener("scroll", () => { card.hidden = true; }, { passive: true });
}

$("open").addEventListener("click", () => {
  if (remaining() > 0 && !previewing()) return; // guard against console tampering of the button
  $("lock").classList.add("hide");
  $("main").classList.remove("hide");
  buildLetter();
  document.querySelectorAll("[data-src]").forEach(el => { el.src = el.dataset.src; });
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) {
      e.target.classList.add("on");
      e.target.querySelectorAll("video").forEach(v => v.play().catch(() => {}));
    } else e.target.querySelectorAll("video").forEach(v => v.pause());
  }), { threshold: .15 });
  document.querySelectorAll(".rv").forEach(el => io.observe(el));
  document.querySelectorAll("video").forEach(v => v.addEventListener("click", () => { v.muted = !v.muted; }));
  tickKnown(); setInterval(tickKnown, 1000); initGlobe();
  scrollTo(0, 0); celebrate();
});
