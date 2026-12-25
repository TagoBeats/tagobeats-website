// TagoBeats Main Site v2 — Vanilla JS (zero React / dc-runtime overhead).
// Handles: Lenis smooth scroll, subtle Hero depth parallax, fit-to-width
// wordmarks, 3D holo-sticker pointer tilt, section-dot scroll spy, mobile menu,
// inline /api/lead email gates, and the 10-track interactive Beat Catalog player.
(function () {
  "use strict";

  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var hoverCapable = window.matchMedia && window.matchMedia("(hover: hover)").matches;
  var finePointer = window.matchMedia && window.matchMedia("(pointer: fine)").matches;
  var lenis = null;

  // =========================================================================
  // 1. SMOOTH SCROLL + SINGLE rAF LOOP (Desktop fine-pointer only; mobile
  //    keeps 100% native iOS/Android momentum scrolling without vh jitter)
  // =========================================================================
  function setupScroll() {
    var desktopMotion = !reduced && finePointer && window.innerWidth >= 1024;
    if (desktopMotion && typeof window.Lenis === "function") {
      lenis = new window.Lenis({
        lerp: 0.09,
        smoothWheel: true,
        wheelMultiplier: 0.95
      });
    }

    var hero = document.getElementById("tb-hero");
    var heroInner = hero && hero.querySelector("[data-hero-inner]");
    var heroCue = hero && hero.querySelector("[data-hero-cue]");
    var lastY = -1;

    if (desktopMotion) {
      function tick(time) {
        if (lenis) lenis.raf(time);
        var y = window.scrollY;
        if (y !== lastY && hero) {
          lastY = y;
          var vh = window.innerHeight || 1;
          var p = Math.min(1, Math.max(0, y / vh));
          if (p < 1.15) {
            if (heroInner) {
              heroInner.style.transform = "translate3d(0," + (-p * 6).toFixed(2) + "vh,0)";
              heroInner.style.opacity = String(Math.max(0, 1 - p * 1.1).toFixed(3));
            }
            if (heroCue) heroCue.style.opacity = String(Math.max(0, 1 - p * 3.5).toFixed(3));
          }
        }
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    }

    // Smooth anchor links
    document.addEventListener("click", function (e) {
      var a = e.target.closest && e.target.closest('a[href^="#"]');
      if (!a) return;
      var id = a.getAttribute("href");
      if (!id || id === "#") return;
      var target = document.querySelector(id);
      if (!target) return;
      e.preventDefault();
      closeMenu();
      if (lenis) lenis.scrollTo(target, { duration: 1.25 });
      else target.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
    });
  }

  // =========================================================================
  // 2. MOBILE MENU & SIDE SECTION-DOT SCROLL SPY
  // =========================================================================
  var menuOpen = false;
  var menuEl = null;
  var menuBtn = null;

  function setMenu(open) {
    menuOpen = open;
    if (menuEl) menuEl.classList.toggle("is-open", open);
    if (menuBtn) menuBtn.setAttribute("aria-expanded", open ? "true" : "false");
    document.body.style.overflow = open ? "hidden" : "";
  }
  function closeMenu() { if (menuOpen) setMenu(false); }

  function setupNavAndSpy() {
    menuEl = document.getElementById("tb-drawer");
    menuBtn = document.getElementById("tb-menu-btn");
    var closeBtn = document.getElementById("tb-drawer-close");

    if (menuBtn) menuBtn.addEventListener("click", function () { setMenu(!menuOpen); });
    if (closeBtn) closeBtn.addEventListener("click", closeMenu);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && menuOpen) closeMenu();
    });

    // Side section-dot spy
    var sections = [].slice.call(document.querySelectorAll("main > section[id]"));
    var dots = [].slice.call(document.querySelectorAll("[data-dot-target]"));
    if (!sections.length || !dots.length || !("IntersectionObserver" in window)) return;

    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        var id = entry.target.id;
        dots.forEach(function (d) {
          d.classList.toggle("is-active", d.getAttribute("data-dot-target") === id);
        });
      });
    }, { rootMargin: "-40% 0px -45% 0px" });
    sections.forEach(function (s) { io.observe(s); });
  }

  // =========================================================================
  // 3. INTERACTIVE 3D HOLO STICKER TILT (desktop pointer only)
  // =========================================================================
  function setupHoloStickers() {
    if (!hoverCapable || reduced) return;
    document.querySelectorAll("[data-holo]").forEach(function (el) {
      el.addEventListener("pointermove", function (e) {
        var r = el.getBoundingClientRect();
        var x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
        var y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
        el.style.setProperty("--mx", x.toFixed(3));
        el.style.setProperty("--my", y.toFixed(3));
      });
      el.addEventListener("pointerleave", function () {
        el.style.setProperty("--mx", "0.5");
        el.style.setProperty("--my", "0.5");
      });
    });
  }

  // =========================================================================
  // 4. REVEALS + EDGE-TO-EDGE MEASURED WORDMARK
  // =========================================================================
  function setupReveals() {
    var targets = [].slice.call(document.querySelectorAll("[data-reveal]"));
    if (!targets.length) return;
    if (reduced || !("IntersectionObserver" in window)) {
      targets.forEach(function (el) { el.classList.add("is-in"); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        e.target.classList.add("is-in");
        io.unobserve(e.target);
      });
    }, { rootMargin: "0px 0px -8% 0px" });
    targets.forEach(function (el) { io.observe(el); });
    setTimeout(function () {
      targets.forEach(function (el) {
        if (el.getBoundingClientRect().top < window.innerHeight * 1.15) el.classList.add("is-in");
      });
    }, 1800);
  }

  function fitText(el) {
    if (!el || !el.parentElement) return;
    var parent = el.parentElement;
    var PROBE = 100;
    var maxPx = parseFloat(el.getAttribute("data-fit-max") || "0");
    function fit() {
      el.style.fontSize = PROBE + "px";
      var cs = getComputedStyle(parent);
      var avail = parent.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      var nat = el.offsetWidth;
      if (nat > 0 && avail > 0) {
        var size = (PROBE * avail) / nat;
        if (maxPx > 0) size = Math.min(size, maxPx);
        el.style.fontSize = size.toFixed(2) + "px";
      }
    }
    fit();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
    if ("ResizeObserver" in window) new ResizeObserver(fit).observe(parent);
    else window.addEventListener("resize", fit);
  }

  // =========================================================================
  // 5. FREE PLUGIN EMAIL GATES (/api/lead)
  // =========================================================================
  function setupPluginGates() {
    var GATES = [
      { prefix: "tb-tc", source: "tagoclip" },
      { prefix: "tb-tp", source: "tagopitch" }
    ];

    function showMsg(prefix, text, ok) {
      var msg = document.getElementById(prefix + "-msg");
      if (!msg) return;
      msg.textContent = text;
      msg.style.color = ok ? "#00FDDC" : "#FF8A7A";
      msg.hidden = false;
    }

    GATES.forEach(function (gate) {
      var cta = document.getElementById(gate.prefix + "-cta");
      var form = document.getElementById(gate.prefix + "-form");
      var email = document.getElementById(gate.prefix + "-email");
      var send = document.getElementById(gate.prefix + "-send");
      if (!cta || !form) return;

      cta.addEventListener("click", function () {
        cta.hidden = true;
        form.hidden = false;
        if (email) email.focus();
      });

      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var value = ((email && email.value) || "").trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
          showMsg(gate.prefix, "That email does not look right.", false);
          return;
        }
        var msg = document.getElementById(gate.prefix + "-msg");
        if (msg) msg.hidden = true;
        if (send) { send.disabled = true; send.textContent = "SENDING..."; }

        fetch("/api/lead", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: value, source: gate.source })
        }).then(function (res) {
          if (!res.ok) throw new Error("bad status");
          form.hidden = true;
          showMsg(gate.prefix, "Sent. The download link is on its way to your inbox (check spam, just in case).", true);
        }).catch(function () {
          if (send) { send.disabled = false; send.textContent = "SEND LINK →"; }
          showMsg(gate.prefix, "Something went wrong. Try again in a minute or mail plugins@robinbusse.dev.", false);
        });
      });
    });
  }

  // =========================================================================
  // 6. BEAT CATALOG + INTERACTIVE WAVEFORM AUDIO PLAYER
  // =========================================================================
  var TRACKS = [
    { id: "TB-001", n: "TB-001", title: "Die Inside",   cover: "uploads_opt/sound_selection/covers_800/01.jpg", src: "uploads_opt/sound_selection/01_Die_inside.mp3",   bpm: 140, key: "D#m", dur: 125, link: "https://www.beatstars.com/tagobeats" },
    { id: "TB-002", n: "TB-002", title: "Outro",        cover: "uploads_opt/sound_selection/covers_800/02.jpg", src: "uploads_opt/sound_selection/02_outro.mp3",        bpm: 130, key: "Dm",  dur: 166, link: "https://www.beatstars.com/tagobeats" },
    { id: "TB-003", n: "TB-003", title: "WWST",         cover: "uploads_opt/sound_selection/covers_800/03.jpg", src: "uploads_opt/sound_selection/03_wwst.mp3",         bpm: 155, key: "Cm",  dur: 129, link: "https://www.beatstars.com/tagobeats" },
    { id: "TB-004", n: "TB-004", title: "Senior Pluto", cover: "uploads_opt/sound_selection/covers_800/04.jpg", src: "uploads_opt/sound_selection/04_senior_pluto.mp3", bpm: 145, key: "Gm",  dur: 127, link: "https://www.beatstars.com/tagobeats" },
    { id: "TB-005", n: "TB-005", title: "Clam",         cover: "uploads_opt/sound_selection/covers_800/05.jpg", src: "uploads_opt/sound_selection/05_clam.mp3",         bpm: 140, key: "Gm",  dur: 167, link: "https://www.beatstars.com/tagobeats" },
    { id: "TB-006", n: "TB-006", title: "Blessing",     cover: "uploads_opt/sound_selection/covers_800/06.jpg", src: "uploads_opt/sound_selection/06_blessing.mp3",     bpm: 160, key: "Am",  dur: 156, link: "https://www.beatstars.com/tagobeats" },
    { id: "TB-007", n: "TB-007", title: "Inu Yasha",    cover: "uploads_opt/sound_selection/covers_800/07.jpg", src: "uploads_opt/sound_selection/07_Inu_Yasha.mp3",    bpm: 149, key: "Gm",  dur: 103, link: "https://www.beatstars.com/tagobeats" },
    { id: "TB-008", n: "TB-008", title: "Spider",       cover: "uploads_opt/sound_selection/covers_800/08.jpg", src: "uploads_opt/sound_selection/08_spider.mp3",       bpm: 160, key: "Fm",  dur: 168, link: "https://www.beatstars.com/tagobeats" },
    { id: "TB-009", n: "TB-009", title: "Ambition",     cover: "uploads_opt/sound_selection/covers_800/09.jpg", src: "uploads_opt/sound_selection/09_ambition.mp3",     bpm: 150, key: "Fm",  dur: 148, link: "https://www.beatstars.com/tagobeats" },
    { id: "TB-010", n: "TB-010", title: "High Tech",    cover: "uploads_opt/sound_selection/covers_800/10.jpg", src: "uploads_opt/sound_selection/10_high_tech.mp3",    bpm: 94,  key: "Am",  dur: 147, link: "https://www.beatstars.com/tagobeats" }
  ];

  function makeWave(id, n) {
    var s = 0;
    for (var i = 0; i < id.length; i++) s = (s * 31 + id.charCodeAt(i)) % 2147483647;
    if (s <= 0) s += 2147483646;
    function rand() { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }
    var sections = 3 + Math.floor(rand() * 2);
    var levels = [];
    for (var j = 0; j < sections; j++) levels.push(0.35 + rand() * 0.65);
    var f1 = 0.25 + rand() * 0.18;
    var f2 = 0.5 + rand() * 0.4;
    var out = [];
    var max = 0.01;
    for (var k = 0; k < n; k++) {
      var t = k / n;
      var idx = Math.min(sections - 1, Math.floor(t * sections));
      var nxt = Math.min(sections - 1, idx + 1);
      var lt = (t * sections) % 1;
      var lvl = levels[idx] * (1 - lt) + levels[nxt] * lt;
      var micro = Math.abs(Math.sin(k * f1) * 0.5 + Math.sin(k * f2 + 1.3) * 0.3);
      var v = Math.max(0.1, (lvl * 0.6 + micro * 0.5 + (rand() - 0.5) * 0.32) * Math.min(1, k / 3) * Math.min(1, (n - 1 - k) / 3));
      out.push(v);
      if (v > max) max = v;
    }
    return out.map(function (v) { return Math.min(1, v / max); });
  }

  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    return Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
  }

  function setupCatalog() {
    var grid = document.getElementById("tb-catalog-grid");
    var playerBar = document.getElementById("tb-player");
    if (!grid || !playerBar) return;

    var audio = new Audio();
    audio.preload = "metadata";
    var activeId = null;
    var playing = false;
    var muted = false;
    var volume = 1;

    var elPlay = playerBar.querySelector("[data-p-play]");
    var elCover = playerBar.querySelector("[data-p-cover]");
    var elNum = playerBar.querySelector("[data-p-num]");
    var elTitle = playerBar.querySelector("[data-p-title]");
    var elTime = playerBar.querySelector("[data-p-time]");
    var elWave = playerBar.querySelector("[data-p-wave]");
    var elBuy = playerBar.querySelector("[data-p-buy]");
    var elVol = playerBar.querySelector("[data-p-vol]");
    var elMute = playerBar.querySelector("[data-p-mute]");
    var elClose = playerBar.querySelector("[data-p-close]");

    var BARS = 52;
    var waveEls = [];

    function renderGrid() {
      grid.innerHTML = TRACKS.map(function (t) {
        return (
          '<button type="button" class="beat-card" data-track-id="' + t.id + '">' +
            '<div class="beat-card__art">' +
              '<img src="' + t.cover + '" alt="' + t.title + '" width="400" height="400" loading="lazy" decoding="async">' +
              '<span class="beat-card__badge" aria-hidden="true">' +
                '<span class="beat-card__tri"></span>' +
                '<span class="beat-card__eq"><i></i><i></i><i></i></span>' +
              '</span>' +
            '</div>' +
            '<div class="beat-card__meta">' +
              '<span class="beat-card__num">' + t.n + '</span>' +
              '<strong class="beat-card__title">' + t.title + '</strong>' +
              '<span class="beat-card__line" aria-hidden="true"></span>' +
              '<span class="beat-card__sub">' + t.bpm + ' BPM · ' + t.key + '</span>' +
            '</div>' +
          '</button>'
        );
      }).join("");
    }
    renderGrid();

    function syncCards() {
      grid.querySelectorAll(".beat-card").forEach(function (card) {
        var isThis = card.getAttribute("data-track-id") === activeId;
        card.classList.toggle("is-active", isThis);
        card.classList.toggle("is-playing", isThis && playing);
      });
    }

    function buildWave(track) {
      var heights = makeWave(track.id, BARS);
      elWave.innerHTML = "";
      waveEls = heights.map(function (h) {
        var span = document.createElement("span");
        span.style.height = Math.round(5 + h * 26) + "px";
        elWave.appendChild(span);
        return span;
      });
    }

    function updateProgress() {
      var track = TRACKS.find(function (t) { return t.id === activeId; });
      if (!track) return;
      var dur = audio.duration || track.dur;
      var p = dur > 0 ? Math.min(1, audio.currentTime / dur) : 0;
      waveEls.forEach(function (span, i) {
        span.classList.toggle("is-lit", (i / BARS) <= p);
      });
      if (elTime) elTime.textContent = fmtTime(audio.currentTime) + " / " + fmtTime(dur);
    }

    function syncPlayBtn() {
      if (!elPlay) return;
      elPlay.setAttribute("data-playing", playing ? "1" : "0");
      elPlay.setAttribute("aria-label", playing ? "Pause track" : "Play track");
    }

    function selectTrack(id) {
      var track = TRACKS.find(function (t) { return t.id === id; });
      if (!track) return;
      if (activeId === id) {
        if (playing) { audio.pause(); playing = false; }
        else { audio.play().catch(function () {}); playing = true; }
      } else {
        activeId = id;
        audio.src = track.src;
        audio.volume = muted ? 0 : volume;
        audio.play().catch(function () {});
        playing = true;
        if (elCover) { elCover.src = track.cover; elCover.alt = track.title; }
        if (elNum) elNum.textContent = track.n;
        if (elTitle) elTitle.textContent = track.title;
        if (elBuy) elBuy.href = track.link;
        buildWave(track);
        playerBar.hidden = false;
      }
      updateProgress();
      syncPlayBtn();
      syncCards();
    }

    function stepTrack(delta) {
      if (!activeId) return;
      var idx = TRACKS.findIndex(function (t) { return t.id === activeId; });
      var next = TRACKS[(idx + delta + TRACKS.length) % TRACKS.length];
      selectTrack(next.id);
    }

    grid.addEventListener("click", function (e) {
      var card = e.target.closest && e.target.closest("[data-track-id]");
      if (!card) return;
      selectTrack(card.getAttribute("data-track-id"));
    });

    // Subtle 3D tilt on beat cards (desktop pointer only)
    if (hoverCapable && !reduced) {
      grid.querySelectorAll(".beat-card").forEach(function (card) {
        card.addEventListener("pointermove", function (e) {
          var r = card.getBoundingClientRect();
          var px = (e.clientX - r.left) / r.width - 0.5;
          var py = (e.clientY - r.top) / r.height - 0.5;
          card.style.transform = "perspective(900px) rotateX(" + (-py * 8).toFixed(2) + "deg) rotateY(" + (px * 8).toFixed(2) + "deg) translateY(-6px)";
        });
        card.addEventListener("pointerleave", function () {
          card.style.transform = "";
        });
      });
    }

    if (elPlay) elPlay.addEventListener("click", function () {
      if (!activeId) return;
      selectTrack(activeId);
    });

    if (elWave) elWave.addEventListener("click", function (e) {
      var track = TRACKS.find(function (t) { return t.id === activeId; });
      if (!track) return;
      var r = elWave.getBoundingClientRect();
      var f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      audio.currentTime = f * (audio.duration || track.dur);
      updateProgress();
    });

    if (elVol) elVol.addEventListener("input", function (e) {
      volume = parseFloat(e.target.value);
      muted = volume === 0;
      audio.volume = volume;
      if (elMute) elMute.setAttribute("data-muted", muted ? "1" : "0");
    });

    if (elMute) elMute.addEventListener("click", function () {
      muted = !muted;
      audio.volume = muted ? 0 : volume;
      elMute.setAttribute("data-muted", muted ? "1" : "0");
    });

    if (elClose) elClose.addEventListener("click", function () {
      audio.pause();
      playing = false;
      activeId = null;
      playerBar.hidden = true;
      syncCards();
    });

    audio.addEventListener("timeupdate", updateProgress);
    audio.addEventListener("ended", function () { stepTrack(1); });

    document.addEventListener("keydown", function (e) {
      if (!activeId) return;
      var tag = document.activeElement && document.activeElement.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === " ") { e.preventDefault(); selectTrack(activeId); }
      else if (e.key === "ArrowRight") { e.preventDefault(); stepTrack(1); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); stepTrack(-1); }
      else if (e.key === "Escape") { if (elClose) elClose.click(); }
    });
  }

  // Plugin demos load after the page itself and one after the other, so they
  // neither compete with the hero image nor boot in the middle of a scroll.
  function setupDemos() {
    var frames = [].slice.call(document.querySelectorAll("iframe[data-src]"));
    var idle = window.requestIdleCallback || function (fn) { setTimeout(fn, 200); };
    function next() {
      var frame = frames.shift();
      if (!frame) return;
      idle(function () {
        frame.addEventListener("load", next, { once: true });
        frame.src = frame.getAttribute("data-src");
      }, { timeout: 1500 });
    }
    if (document.readyState === "complete") next();
    else window.addEventListener("load", next, { once: true });
  }

  function init() {
    setupDemos();
    setupScroll();
    setupNavAndSpy();
    setupHoloStickers();
    setupReveals();
    setupPluginGates();
    setupCatalog();
    document.querySelectorAll("[data-fit-wordmark]").forEach(fitText);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
