// Scrolltide engine + interactive controls for TagoClip Pro v2.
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
  // 2. UNPINNED SCROLL-DRAWN SIGNAL PATH (6 stages + Delta tap)
  // =========================================================================
  var SIGNAL_STEPS = [
    {
      num: "01",
      name: "MONO LOW",
      sub: "SIDE HIGHPASS BEFORE CLIPPING",
      body: "Sums everything below your chosen cutoff to mono before clipping, keeping wide 808s and sub bass dead center into the curve."
    },
    {
      num: "02",
      name: "DRIVE",
      sub: "INTO THE TRANSFER CURVE",
      body: "Feeds input gain straight into the clipper, pushing stray drum transients or driving the whole bus with one control."
    },
    {
      num: "03",
      name: "CLIP · ADAA 4X",
      sub: "FRUITY · SILKY · BRICK",
      body: "Cloned Fruity curve plus Silky and Brick, running anti-derivative anti-aliasing up to 4x for cleaner highs at roughly half the CPU of 8x oversampling."
    },
    {
      num: "04",
      name: "MIX",
      sub: "PARALLEL BLEND",
      body: "Blends dry and clipped signals cleanly in parallel, while the delta tap lets you solo only what the clipper removed."
    },
    {
      num: "05",
      name: "AUTO GAIN",
      sub: "LEVEL-MATCHED A/B",
      body: "Compensates for the loudness added by drive, so toggling bypass compares tone and punch instead of volume."
    },
    {
      num: "06",
      name: "TRUE PEAK",
      sub: "CEILING ALWAYS LAST",
      body: "True peak limiter stage down to -12 dBTP sitting after mix, auto gain and output so nothing slips past it."
    },
    {
      num: "TAP",
      name: "DELTA",
      sub: "SOLO CLIPPED PEAKS",
      body: "Taps right after the clipper stage to play only what got shaved off, so you hear the exact trade-off for loudness."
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
      if (numEl) numEl.textContent = s.num === "TAP" ? "DELTA TAP" : (s.num + " / 06");
      if (nameEl) nameEl.textContent = s.name;
      if (subEl) subEl.textContent = s.sub;
      if (bodyEl) bodyEl.textContent = s.body;

      var barIdx = idx === 6 ? 2 : idx;
      stepBars.forEach(function (b, i) {
        b.setAttribute("data-active", i <= barIdx ? "1" : "0");
        b.setAttribute("aria-pressed", i === barIdx ? "true" : "false");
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

    // Legs 0..5 are the main 6-stage chain; leg 6 is the delta branch off CLIP
    var svgData = svgs.map(function (svg) {
      return {
        svg: svg,
        legs: [
          svg.querySelector('[data-leg="0"]'),
          svg.querySelector('[data-leg="1"]'),
          svg.querySelector('[data-leg="2"]'),
          svg.querySelector('[data-leg="3"]'),
          svg.querySelector('[data-leg="4"]'),
          svg.querySelector('[data-leg="5"]'),
          svg.querySelector('[data-leg="6"]')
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
      setStep(5);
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

      var u = range(p, 0.03, 0.96) * 6;
      var active = clamp(Math.floor(u), 0, 5);

      svgData.forEach(function (d) {
        var isVisible = d.svg.offsetParent !== null;
        for (var i = 0; i < 6; i++) {
          var path = d.legs[i];
          if (!path) continue;
          var k = easeOutCubic(clamp(u - i));
          path.style.strokeDashoffset = String((1 - k).toFixed(4));
          if (isVisible && i === active && d.rider) {
            var len = path.getTotalLength();
            if (len > 0) {
              var pt = path.getPointAtLength(len * k);
              d.rider.setAttribute("transform", "translate(" + pt.x.toFixed(1) + " " + pt.y.toFixed(1) + ")");
            }
          }
        }
        // Delta branch draws alongside CLIP/MIX transition (u between 2.2 and 3.5)
        var deltaPath = d.legs[6];
        if (deltaPath) {
          var kd = easeOutCubic(clamp((u - 2.2) / 1.1));
          deltaPath.style.strokeDashoffset = String((1 - kd).toFixed(4));
        }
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
  // 3. PRO DEMO EMBED (falls back cleanly to poster on file://)
  // =========================================================================
  function setupProEmbed() {
    if (window.location.protocol === "file:") return;
    document.querySelectorAll("iframe[data-tb-pro-demo][data-src]").forEach(function (frame) {
      var src = frame.getAttribute("data-src");
      if (!src) return;
      frame.addEventListener("load", function () {
        frame.style.opacity = "1";
      }, { once: true });
      // After the page itself, so the demo does not compete with the poster.
      if (document.readyState === "complete") frame.src = src;
      else window.addEventListener("load", function () { frame.src = src; }, { once: true });
    });
  }

  // =========================================================================
  // 4. REVEALS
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
    setupProEmbed();
    watchReveals();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
