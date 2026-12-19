// Scrolltide engine + interactive controls for TagoPitch v2.
// Single requestAnimationFrame loop: Lenis advances first, then the unpinned
// signal-path stage reads its viewport progress and writes directly to SVG DOM.
(function () {
  "use strict";

  var clamp = function (v, min, max) {
    if (min === undefined) min = 0;
    if (max === undefined) max = 1;
    return Math.min(max, Math.max(min, v));
  };
  var range = function (v, a, b) { return clamp((v - a) / (b - a)); };
  var easeOutCubic = function (t) { return 1 - Math.pow(1 - t, 3); };

  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var subscribers = new Set();
  var lenis = null;

  function startScroll() {
    if (!reduced && typeof window.Lenis === "function") {
      lenis = new window.Lenis({
        lerp: 0.09,
        smoothWheel: true,
        wheelMultiplier: 0.9
      });
    }
    var loop = function (time) {
      if (lenis) lenis.raf(time);
      subscribers.forEach(function (fn) { fn(time); });
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  function onFrame(fn) {
    subscribers.add(fn);
    return function () { subscribers.delete(fn); };
  }

  // Smooth anchor jumps through Lenis
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#"]');
    if (!a) return;
    var id = a.getAttribute("href");
    if (!id || id === "#") return;
    var target = document.querySelector(id);
    if (!target) return;
    e.preventDefault();
    if (lenis) lenis.scrollTo(target, { duration: 1.2 });
    else target.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
  });

  // =========================================================================
  // 1. MOBILE DRAWER
  // =========================================================================
  function setupDrawer() {
    var btn = document.getElementById("tb-menu-btn");
    var drawer = document.getElementById("tb-drawer");
    var closeBtn = document.getElementById("tb-drawer-close");
    if (!btn || !drawer) return;

    function open() {
      drawer.classList.add("is-open");
      btn.setAttribute("aria-expanded", "true");
    }
    function close() {
      drawer.classList.remove("is-open");
      btn.setAttribute("aria-expanded", "false");
    }

    btn.addEventListener("click", open);
    if (closeBtn) closeBtn.addEventListener("click", close);
    drawer.addEventListener("click", function (e) {
      if (e.target === drawer || (e.target.closest && e.target.closest("a"))) {
        close();
      }
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && drawer.classList.contains("is-open")) {
        close();
        btn.focus();
      }
    });
  }

  // =========================================================================
  // 2. UNPINNED SCROLL-DRAWN SIGNAL PATH (4 STAGES)
  // =========================================================================
  var SIGNAL_STEPS = [
    {
      num: "01",
      name: "PITCH (±12 ST)",
      sub: "OCTAVE RANGE",
      body: "Shifts a vocal up or down a full octave, with per-semitone level compensation so the output stays steady while you sweep."
    },
    {
      num: "02",
      name: "FORMANT",
      sub: "INDEPENDENT TONE",
      body: "Moves vocal character independently from pitch, or locks the natural tone while big pitch shifts stay sounding like a real voice."
    },
    {
      num: "03",
      name: "MIX",
      sub: "PARALLEL BLEND",
      body: "Blends the shifted signal back against the dry take for instant octaves, thick doubles and tucked harmonies."
    },
    {
      num: "04",
      name: "GAIN & PRESETS",
      sub: "SLOT INTO THE MIX",
      body: "Levels the blended track straight into your vocal bus, with one-click starting points for deep voices, ad-libs and hooks."
    }
  ];

  function setupSignalStage() {
    var section = document.getElementById("signal-path");
    var board = section && section.querySelector("[data-sig-board]");
    if (!section || !board) return;

    var svgs = [].slice.call(board.querySelectorAll("svg[data-sig-svg]"));
    var stepBars = [].slice.call(section.querySelectorAll(".sig-stepbar"));
    var allNodes = [].slice.call(section.querySelectorAll("[data-sig-stage]"));

    var numEl = section.querySelector("[data-sig-num]");
    var nameEl = section.querySelector("[data-sig-name]");
    var subEl = section.querySelector("[data-sig-sub]");
    var bodyEl = section.querySelector("[data-sig-body]");
    var pctEl = section.querySelector("[data-sig-pct]");

    var current = -1;
    var lockedStage = null;
    var lockedScrollY = 0;

    function setStep(idx) {
      if (idx === current) return;
      current = idx;
      var s = SIGNAL_STEPS[idx];
      if (!s) return;
      if (numEl) numEl.textContent = s.num + " / 04";
      if (nameEl) nameEl.textContent = s.name;
      if (subEl) subEl.textContent = s.sub;
      if (bodyEl) bodyEl.textContent = s.body;
      stepBars.forEach(function (b, i) {
        b.setAttribute("data-active", i <= idx ? "1" : "0");
        b.setAttribute("aria-pressed", i === idx ? "true" : "false");
      });
      allNodes.forEach(function (n) {
        var stageIdx = Number(n.getAttribute("data-sig-stage"));
        n.setAttribute("data-lit", stageIdx <= idx ? "1" : "0");
        n.setAttribute("data-current", stageIdx === idx ? "1" : "0");
      });
    }

    function lockStage(idx) {
      lockedStage = clamp(idx, 0, SIGNAL_STEPS.length - 1);
      lockedScrollY = window.scrollY;
      setStep(lockedStage);
    }

    allNodes.forEach(function (node) {
      var idx = Number(node.getAttribute("data-sig-stage"));
      node.addEventListener("click", function () { lockStage(idx); });
      node.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          lockStage(idx);
        }
      });
    });

    stepBars.forEach(function (bar, idx) {
      bar.addEventListener("click", function () { lockStage(idx); });
    });

    var svgData = svgs.map(function (svg) {
      return {
        svg: svg,
        legs: [
          svg.querySelector('[data-leg="0"]'),
          svg.querySelector('[data-leg="1"]'),
          svg.querySelector('[data-leg="2"]'),
          svg.querySelector('[data-leg="3"]')
        ],
        rider: svg.querySelector(".sig-rider")
      };
    });

    if (reduced) {
      svgData.forEach(function (d) {
        d.legs.forEach(function (path) {
          if (path) path.style.strokeDashoffset = "0";
        });
        if (d.rider) d.rider.style.display = "none";
      });
      if (pctEl) pctEl.textContent = "100%";
      setStep(1);
      return;
    }

    setStep(0);
    var lastP = -1;

    onFrame(function () {
      var rect = board.getBoundingClientRect();
      var vh = window.innerHeight || 1;
      if (rect.bottom < -vh * 0.25 || rect.top > vh * 1.25) return;

      var p = clamp((vh * 0.84 - rect.top) / (vh * 0.56 + rect.height * 0.4));
      if (Math.abs(p - lastP) < 0.0005) return;
      lastP = p;

      var u = range(p, 0.03, 0.96) * 4;
      var active = clamp(Math.floor(u), 0, 3);

      svgData.forEach(function (d) {
        var isVisible = d.svg.offsetParent !== null;
        d.legs.forEach(function (path, i) {
          if (!path) return;
          var k = easeOutCubic(clamp(u - i));
          path.style.strokeDashoffset = String((1 - k).toFixed(4));
          if (isVisible && i === active && d.rider) {
            var len = path.getTotalLength();
            if (len > 0) {
              var pt = path.getPointAtLength(len * k);
              d.rider.setAttribute("transform", "translate(" + pt.x.toFixed(1) + " " + pt.y.toFixed(1) + ")");
            }
          }
        });
      });

      if (pctEl) {
        pctEl.textContent = Math.round(range(p, 0.03, 0.96) * 100) + "%";
      }

      if (lockedStage !== null) {
        if (Math.abs(window.scrollY - lockedScrollY) > 80) {
          lockedStage = null;
          setStep(active);
        }
      } else {
        setStep(active);
      }
    });
  }

  // =========================================================================
  // 3. OPEN EMAIL LEAD GATES (/api/lead -> inline Pro/TagoClip next-step card)
  // =========================================================================
  function setupLeadGates() {
    document.querySelectorAll("[data-lead-gate]").forEach(function (gate) {
      var form = gate.querySelector("[data-lead-form]");
      var emailInput = gate.querySelector("[data-lead-email]");
      var sendBtn = gate.querySelector("[data-lead-send]");
      var msgEl = gate.querySelector("[data-lead-msg]");
      var afterCard = gate.querySelector("[data-lead-after]");
      if (!form || !emailInput || !sendBtn) return;

      function showMsg(text, ok) {
        if (!msgEl) return;
        msgEl.textContent = text;
        msgEl.style.color = ok ? "#00FDDC" : "#FF8A7A";
        msgEl.hidden = false;
      }

      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var value = (emailInput.value || "").trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
          showMsg("That email does not look right.", false);
          emailInput.focus();
          return;
        }
        if (msgEl) msgEl.hidden = true;
        sendBtn.disabled = true;
        var labelSpan = sendBtn.querySelector("[data-btn-label]");
        if (labelSpan) labelSpan.textContent = "SENDING…";

        fetch("/api/lead", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: value, source: "tagopitch" })
        }).then(function (res) {
          if (!res.ok) throw new Error("bad status");
          form.hidden = true;
          if (msgEl) msgEl.hidden = true;
          if (afterCard) afterCard.hidden = false;
        }).catch(function () {
          sendBtn.disabled = false;
          if (labelSpan) labelSpan.textContent = "SEND LINK";
          showMsg("Something went wrong. Try again in a minute or mail plugins@robinbusse.dev.", false);
        });
      });
    });
  }

  // =========================================================================
  // 4. LAZY-ARMING LOCKSTEP A/B AUDIO PLAYER (3 Vocal Variants)
  // =========================================================================
  function setupABPlayers() {
    var SOURCES = {
      vocal: {
        dry: "uploads_opt/audio/tagopitch_vocal_dry.mp3",
        up: "uploads_opt/audio/tagopitch_vocal_up.mp3",
        deep: "uploads_opt/audio/tagopitch_vocal_deep.mp3"
      }
    };

    document.querySelectorAll("[data-ab-player]").forEach(function (root) {
      var srcs = SOURCES[root.getAttribute("data-ab-id")];
      if (!srcs) return;

      var players = {};
      Object.keys(srcs).forEach(function (key) {
        var a = new Audio();
        a.preload = "auto";
        players[key] = a;
      });
      var keys = Object.keys(players);

      var armed = false;
      function arm() {
        if (armed) return;
        armed = true;
        keys.forEach(function (k) { players[k].src = srcs[k]; });
      }
      var near = !("IntersectionObserver" in window);
      var touched = false;
      function maybeArm() { if (near && touched) arm(); }
      if (!near) {
        var armIo = new IntersectionObserver(function (entries) {
          if (!entries[0].isIntersecting) return;
          near = true;
          armIo.disconnect();
          maybeArm();
        }, { rootMargin: "200px 0px" });
        armIo.observe(root);
      }
      ["scroll", "pointerdown", "pointermove", "touchstart", "keydown"].forEach(function (type) {
        window.addEventListener(type, function () { touched = true; maybeArm(); }, { once: true, passive: true });
      });

      var current = keys[0];
      var playing = false;
      var playBtn = root.querySelector("[data-ab-play]");
      var iconPlay = root.querySelector("[data-ab-icon-play]");
      var iconPause = root.querySelector("[data-ab-icon-pause]");
      var bar = root.querySelector("[data-ab-bar]");

      function applyMutes() {
        keys.forEach(function (k) { players[k].muted = (k !== current); });
      }

      function setIcon() {
        if (iconPlay) iconPlay.style.display = playing ? "none" : "block";
        if (iconPause) iconPause.style.display = playing ? "block" : "none";
      }

      function tick() {
        var a = players[current];
        if (a && a.duration && bar) bar.style.width = (a.currentTime / a.duration * 100) + "%";
        if (playing) requestAnimationFrame(tick);
      }

      if (playBtn) {
        playBtn.addEventListener("click", function () {
          if (playing) {
            keys.forEach(function (k) { players[k].pause(); });
            playing = false;
          } else {
            arm();
            applyMutes();
            keys.forEach(function (k) { players[k].play(); });
            playing = true;
            requestAnimationFrame(tick);
          }
          setIcon();
        });
      }

      players[current].addEventListener("ended", function () {
        playing = false;
        keys.forEach(function (k) {
          players[k].pause();
          players[k].currentTime = 0;
        });
        if (bar) bar.style.width = "0%";
        setIcon();
      });

      root.querySelectorAll(".tb-ab-chip").forEach(function (chip) {
        chip.addEventListener("click", function () {
          var next = chip.getAttribute("data-variant");
          if (next === current) return;
          current = next;
          applyMutes();
          root.querySelectorAll(".tb-ab-chip").forEach(function (c) {
            c.setAttribute("data-active", c === chip ? "1" : "0");
          });
        });
      });
    });
  }

  // =========================================================================
  // 5. PRO DEMO EMBED (falls back cleanly to poster on file://)
  // =========================================================================
  function setupProEmbed() {
    if (window.location.protocol === "file:") return;
    document.querySelectorAll("iframe[data-tb-pro-demo][data-src]").forEach(function (frame) {
      var src = frame.getAttribute("data-src");
      if (!src) return;
      frame.addEventListener("load", function () {
        frame.style.opacity = "1";
      }, { once: true });
      frame.src = src;
    });
  }

  // =========================================================================
  // 6. REVEALS (patterns/reveals.md)
  // =========================================================================
  function watchReveals() {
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
        var r = el.getBoundingClientRect();
        if (r.top < window.innerHeight * 1.1) el.classList.add("is-in");
      });
    }, 1500);
  }

  function init() {
    startScroll();
    setupDrawer();
    setupSignalStage();
    setupLeadGates();
    setupABPlayers();
    setupProEmbed();
    watchReveals();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
