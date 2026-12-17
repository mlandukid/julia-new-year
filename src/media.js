// One video with sound at a time. Tapping a video turns its sound on and mutes the
// others. Tapping it again mutes it. Every video starts muted (phones require that).
export function setupVideos(root) {
    const vids = [...root.querySelectorAll("video")], badges = new Map();
    const paint = v => { badges.get(v).textContent = v.muted ? "🔇 Tap for sound" : "🔊 Sound on"; };
    vids.forEach(v => {
        v.muted = true;
        const b = document.createElement("span");
        b.className = "snd";
        v.parentElement.append(b);
        badges.set(v, b);
        paint(v);
        v.addEventListener("click", () => {
            const turnOn = v.muted;
            vids.forEach(o => { o.muted = true; paint(o); });
            if (turnOn) { v.muted = false; v.play().catch(() => {}); paint(v); }
        });
    });
}