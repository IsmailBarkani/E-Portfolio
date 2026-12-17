/* Ismail Barkani — Portfolio interactions (no dependencies) */
(function () {
    "use strict";

    var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var finePointer = window.matchMedia("(pointer: fine)").matches;

    /* ---------- Preloader ---------- */
    function hideLoader() {
        var loader = document.getElementById("loader");
        if (!loader || loader.classList.contains("done")) return;
        loader.classList.add("done");
        document.body.classList.remove("is-loading");
        startTyping();
    }
    window.addEventListener("load", function () { setTimeout(hideLoader, reduceMotion ? 0 : 450); });
    setTimeout(hideLoader, 4000); // safety net if an asset hangs

    /* ---------- Footer year ---------- */
    var year = document.getElementById("year");
    if (year) year.textContent = new Date().getFullYear();

    /* ---------- Nav: scrolled state, progress, to-top, scroll-spy ---------- */
    var nav = document.querySelector(".nav");
    var progress = document.getElementById("progress");
    var toTop = document.getElementById("to-top");
    var timeline = document.querySelector(".timeline");
    var ticking = false;

    function onScroll() {
        var y = window.scrollY;
        var max = document.documentElement.scrollHeight - window.innerHeight;
        nav.classList.toggle("scrolled", y > 20);
        progress.style.transform = "scaleX(" + (max > 0 ? y / max : 0) + ")";
        toTop.classList.toggle("show", y > 700);

        if (timeline && !reduceMotion) {
            var r = timeline.getBoundingClientRect();
            var p = (window.innerHeight * 0.75 - r.top) / r.height;
            timeline.style.setProperty("--line", Math.max(0, Math.min(1, p)).toFixed(3));
        }
        ticking = false;
    }
    window.addEventListener("scroll", function () {
        if (!ticking) { requestAnimationFrame(onScroll); ticking = true; }
    }, { passive: true });
    onScroll();

    toTop.addEventListener("click", function () { window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" }); });

    var links = Array.prototype.slice.call(document.querySelectorAll(".nav-links a[href^='#']"));
    var spy = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
            if (!e.isIntersecting) return;
            links.forEach(function (a) { a.classList.toggle("active", a.getAttribute("href") === "#" + e.target.id); });
        });
    }, { rootMargin: "-45% 0px -50% 0px" });
    document.querySelectorAll("main section[id]").forEach(function (s) { spy.observe(s); });

    // mobile menu
    var toggle = document.querySelector(".nav-toggle");
    toggle.addEventListener("click", function () {
        var open = nav.classList.toggle("open");
        toggle.setAttribute("aria-expanded", open);
        toggle.innerHTML = open ? '<i class="fa fa-times"></i>' : '<i class="fa fa-bars"></i>';
    });
    links.forEach(function (a) {
        a.addEventListener("click", function () {
            nav.classList.remove("open");
            toggle.setAttribute("aria-expanded", "false");
            toggle.innerHTML = '<i class="fa fa-bars"></i>';
        });
    });

    /* ---------- Reveal on scroll (with stagger groups) ---------- */
    document.querySelectorAll("[data-stagger]").forEach(function (group) {
        var step = parseFloat(group.getAttribute("data-stagger")) || 0.08;
        Array.prototype.forEach.call(group.children, function (child, i) {
            child.classList.add("reveal");
            child.style.setProperty("--d", (i * step).toFixed(2) + "s");
        });
    });

    var revealer = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
            if (!e.isIntersecting) return;
            var el = e.target;
            el.classList.add("in");
            revealer.unobserve(el);
            // once revealed, drop the reveal transition so hover effects respond instantly
            var delay = parseFloat(getComputedStyle(el).getPropertyValue("--d")) || 0;
            setTimeout(function () { el.classList.remove("reveal", "from-left", "from-right", "zoom"); }, (delay + 1) * 1000);
            if (e.target.hasAttribute("data-count")) countUp(e.target);
            e.target.querySelectorAll("[data-count]").forEach(countUp);
        });
    }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
    document.querySelectorAll(".reveal, .lang-card").forEach(function (el) { revealer.observe(el); });

    /* ---------- Counters ---------- */
    function countUp(el) {
        if (el.dataset.done) return;
        el.dataset.done = "1";
        var target = parseFloat(el.getAttribute("data-count"));
        var suffix = el.getAttribute("data-suffix") || "";
        if (reduceMotion) { el.textContent = target + suffix; return; }
        var start = null, dur = 1600;
        function frame(t) {
            if (!start) start = t;
            var k = Math.min(1, (t - start) / dur);
            var eased = 1 - Math.pow(1 - k, 3);
            el.textContent = Math.round(target * eased) + suffix;
            if (k < 1) requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
    }

    /* ---------- Typing effect ---------- */
    var typed = document.getElementById("typed");
    var roles = ["Senior Site Reliability Engineer", "Multi-cloud Infrastructure", "Kubernetes & Infrastructure as Code", "GPU infrastructure for AI workloads", "Cloud FinOps automation"];
    var typingStarted = false;

    function startTyping() {
        if (!typed || typingStarted) return;
        typingStarted = true;
        if (reduceMotion) { typed.textContent = roles[0]; return; }
        var r = 0, i = 0, deleting = false;
        (function tick() {
            var word = roles[r];
            i += deleting ? -1 : 1;
            typed.textContent = word.slice(0, i);
            var delay = deleting ? 32 : 68;
            if (!deleting && i === word.length) { deleting = true; delay = 1900; }
            else if (deleting && i === 0) { deleting = false; r = (r + 1) % roles.length; delay = 380; }
            setTimeout(tick, delay);
        })();
    }

    /* ---------- Card spotlight glow (follows the mouse) ---------- */
    if (finePointer) {
        document.addEventListener("pointermove", function (e) {
            var card = e.target.closest && e.target.closest(".card");
            if (!card) return;
            var r = card.getBoundingClientRect();
            card.style.setProperty("--mx", (e.clientX - r.left) + "px");
            card.style.setProperty("--my", (e.clientY - r.top) + "px");
        }, { passive: true });

        var glow = document.querySelector(".cursor-glow");
        if (glow && !reduceMotion) {
            var gx = -1000, gy = -1000, tx = -1000, ty = -1000, running = false;
            document.addEventListener("pointermove", function (e) {
                tx = e.clientX; ty = e.clientY;
                if (!running) { running = true; requestAnimationFrame(follow); }
            }, { passive: true });
            function follow() {
                gx += (tx - gx) * 0.12;
                gy += (ty - gy) * 0.12;
                glow.style.transform = "translate3d(" + gx + "px," + gy + "px,0)";
                if (Math.abs(tx - gx) > 0.5 || Math.abs(ty - gy) > 0.5) requestAnimationFrame(follow);
                else running = false;
            }
        }
    }

    /* ---------- Projects: show more ---------- */
    var moreBtn = document.getElementById("more-projects");
    if (moreBtn) {
        moreBtn.addEventListener("click", function () {
            var grid = document.querySelector(".projects-grid");
            var open = grid.classList.toggle("show-all");
            moreBtn.innerHTML = open ? 'Show fewer projects <i class="fa fa-angle-up"></i>' : 'Show more projects <i class="fa fa-angle-down"></i>';
            if (open) {
                grid.querySelectorAll(".project.extra").forEach(function (el, i) {
                    el.classList.remove("in");
                    el.classList.add("reveal");
                    el.style.setProperty("--d", (i * 0.08) + "s");
                    revealer.observe(el);
                });
            }
        });
    }

    /* ---------- Gallery filter ---------- */
    var filters = document.querySelectorAll(".filter");
    var shots = document.querySelectorAll(".shot");
    filters.forEach(function (btn) {
        btn.addEventListener("click", function () {
            var f = btn.getAttribute("data-filter");
            filters.forEach(function (b) { b.classList.toggle("active", b === btn); b.setAttribute("aria-pressed", b === btn); });
            shots.forEach(function (s) {
                var show = f === "all" || s.getAttribute("data-cat") === f;
                if (show) {
                    s.classList.remove("gone");
                    requestAnimationFrame(function () { s.classList.remove("hidden"); });
                } else {
                    s.classList.add("hidden");
                    setTimeout(function () { if (s.classList.contains("hidden")) s.classList.add("gone"); }, 420);
                }
            });
        });
    });

    /* ---------- Hero network canvas ---------- */
    var canvas = document.getElementById("network");
    if (canvas && canvas.getContext) {
        var ctx = canvas.getContext("2d");
        var dpr = Math.min(window.devicePixelRatio || 1, 2);
        var W, H, nodes = [], mouse = { x: -9999, y: -9999 };
        var LINK = 140;

        function resize() {
            var rect = canvas.getBoundingClientRect();
            W = rect.width; H = rect.height;
            canvas.width = W * dpr; canvas.height = H * dpr;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            var count = Math.round(Math.min(90, (W * H) / 16000));
            nodes = [];
            for (var i = 0; i < count; i++) {
                nodes.push({
                    x: Math.random() * W,
                    y: Math.random() * H,
                    vx: (Math.random() - 0.5) * 0.35,
                    vy: (Math.random() - 0.5) * 0.35,
                    r: Math.random() * 1.6 + 0.8,
                    hue: Math.random() < 0.5 ? "34,211,238" : "139,92,246",
                    phase: Math.random() * Math.PI * 2
                });
            }
        }

        function draw(t) {
            ctx.clearRect(0, 0, W, H);
            for (var i = 0; i < nodes.length; i++) {
                var a = nodes[i];
                if (!reduceMotion) {
                    a.x += a.vx; a.y += a.vy;
                    if (a.x < 0 || a.x > W) a.vx *= -1;
                    if (a.y < 0 || a.y > H) a.vy *= -1;
                    // gentle repulsion from the cursor
                    var mdx = a.x - mouse.x, mdy = a.y - mouse.y, md = Math.sqrt(mdx * mdx + mdy * mdy);
                    if (md < 120 && md > 0) { a.x += (mdx / md) * 0.9; a.y += (mdy / md) * 0.9; }
                }
                for (var j = i + 1; j < nodes.length; j++) {
                    var b = nodes[j];
                    var dx = a.x - b.x, dy = a.y - b.y, d = Math.sqrt(dx * dx + dy * dy);
                    if (d < LINK) {
                        ctx.strokeStyle = "rgba(" + a.hue + "," + (0.18 * (1 - d / LINK)).toFixed(3) + ")";
                        ctx.lineWidth = 1;
                        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
                    }
                }
                var pulse = 0.55 + 0.45 * Math.sin(t / 900 + a.phase);
                ctx.fillStyle = "rgba(" + a.hue + "," + (0.5 + 0.4 * pulse).toFixed(3) + ")";
                ctx.shadowColor = "rgba(" + a.hue + ",0.9)";
                ctx.shadowBlur = 10 * pulse;
                ctx.beginPath(); ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2); ctx.fill();
                ctx.shadowBlur = 0;
            }
            if (!reduceMotion && heroVisible) requestAnimationFrame(draw);
        }

        var heroVisible = true;
        new IntersectionObserver(function (entries) {
            var was = heroVisible;
            heroVisible = entries[0].isIntersecting;
            if (heroVisible && !was && !reduceMotion) requestAnimationFrame(draw);
        }).observe(canvas);

        canvas.parentElement.addEventListener("pointermove", function (e) {
            var r = canvas.getBoundingClientRect();
            mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top;
        }, { passive: true });
        canvas.parentElement.addEventListener("pointerleave", function () { mouse.x = mouse.y = -9999; });

        var resizeTimer;
        window.addEventListener("resize", function () {
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(function () { resize(); if (reduceMotion) draw(0); }, 150);
        });
        resize();
        requestAnimationFrame(draw);
    }
})();
