/* Ismail Barkani — Portfolio interactions (no dependencies) */
(function () {
    "use strict";

    var root = document.documentElement;
    var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;

    /* ---------- Theme (light / dark) ---------- */
    var themeBtn = document.querySelector(".theme-btn");
    function setTheme(t) {
        root.setAttribute("data-theme", t);
        themeBtn.setAttribute("aria-label", t === "dark" ? "Switch to light theme" : "Switch to dark theme");
    }
    setTheme(root.getAttribute("data-theme") || "light");
    themeBtn.addEventListener("click", function () {
        var next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
        setTheme(next);
        try { localStorage.setItem("theme", next); } catch (e) { /* storage unavailable */ }
    });

    /* ---------- Intro animation ---------- */
    requestAnimationFrame(function () {
        requestAnimationFrame(function () { document.body.classList.add("loaded"); });
    });

    /* ---------- Local time in Grenoble ---------- */
    var clock = document.getElementById("clock");
    function tick() {
        var t = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" }).format(new Date());
        clock.textContent = "Grenoble " + t;
    }
    tick();
    setInterval(tick, 20000);

    /* ---------- Career "uptime" bars (one per month) ---------- */
    var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    var phases = [
        { from: [2021, 3], to: [2021, 9], cls: "p-grad", label: "Graduation project, Eviden" },
        { from: [2021, 10], to: [2022, 2], cls: "p-study", label: "Master MoSIG, Grenoble INP - ENSIMAG" },
        { from: [2022, 3], to: [2025, 8], cls: "p-eviden", label: "DevOps Engineer, Eviden" },
        { from: [2025, 9], to: null, cls: "p-criteo", label: "Senior SRE, Criteo" }
    ];
    var bars = document.getElementById("bars");
    var info = document.getElementById("bar-info");
    var now = new Date();
    var endKey = now.getFullYear() * 12 + now.getMonth();
    var startKey = 2021 * 12 + 2; // March 2021
    var total = endKey - startKey + 1;
    var defaultInfo = total + " months since Mar 2021";
    info.textContent = defaultInfo;

    for (var k = startKey; k <= endKey; k++) {
        var y = Math.floor(k / 12), m = k % 12 + 1;
        var phase = phases.filter(function (p) {
            var a = p.from[0] * 12 + p.from[1] - 1;
            var b = p.to ? p.to[0] * 12 + p.to[1] - 1 : Infinity;
            return k >= a && k <= b;
        })[0];
        var bar = document.createElement("i");
        bar.className = phase.cls;
        bar.style.setProperty("--d", ((k - startKey) * 0.012 + 0.35).toFixed(3) + "s");
        bar.setAttribute("data-info", MONTHS[m - 1] + " " + y + " · " + phase.label);
        bars.appendChild(bar);
    }
    bars.addEventListener("mouseover", function (e) {
        if (e.target.tagName === "I") info.textContent = e.target.getAttribute("data-info");
    });
    bars.addEventListener("mouseleave", function () { info.textContent = defaultInfo; });

    /* ---------- Nav: border on scroll, scroll-spy, mobile menu ---------- */
    var nav = document.querySelector(".nav");
    window.addEventListener("scroll", function () {
        nav.classList.toggle("scrolled", window.scrollY > 8);
    }, { passive: true });

    var links = Array.prototype.slice.call(document.querySelectorAll(".nav-links a"));
    var spy = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
            if (!e.isIntersecting) return;
            links.forEach(function (a) { a.classList.toggle("active", a.getAttribute("href") === "#" + e.target.id); });
        });
    }, { rootMargin: "-40% 0px -55% 0px" });
    document.querySelectorAll("main section[id]").forEach(function (s) { spy.observe(s); });

    var menuBtn = document.querySelector(".menu-btn");
    menuBtn.addEventListener("click", function () {
        var open = nav.classList.toggle("open");
        menuBtn.setAttribute("aria-expanded", open);
        menuBtn.textContent = open ? "Close" : "Menu";
    });
    links.forEach(function (a) {
        a.addEventListener("click", function () {
            nav.classList.remove("open");
            menuBtn.setAttribute("aria-expanded", "false");
            menuBtn.textContent = "Menu";
        });
    });

    /* ---------- Scroll reveal ---------- */
    var revealer = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
            if (!e.isIntersecting) return;
            e.target.classList.add("in");
            revealer.unobserve(e.target);
        });
    }, { threshold: 0.1, rootMargin: "0px 0px -40px 0px" });
    document.querySelectorAll(".reveal").forEach(function (el) { revealer.observe(el); });

    /* ---------- Projects: show more ---------- */
    var more = document.getElementById("more-projects");
    more.addEventListener("click", function () {
        var list = document.querySelector(".projects");
        var open = list.classList.toggle("show-all");
        more.textContent = open ? "− Show fewer" : "+ Show earlier projects";
        more.setAttribute("aria-expanded", open);
        if (open) {
            list.querySelectorAll(".project.extra").forEach(function (el, i) {
                el.classList.remove("in");
                el.classList.add("reveal");
                el.style.setProperty("--d", (i * 0.06) + "s");
                revealer.observe(el);
            });
        }
    });

    /* ---------- Project image preview that follows the cursor ---------- */
    var preview = document.querySelector(".preview");
    if (preview && finePointer) {
        var img = preview.querySelector("img");
        var px = 0, py = 0, tx = 0, ty = 0, raf = null;
        function follow() {
            px += (tx - px) * 0.18;
            py += (ty - py) * 0.18;
            preview.style.transform = "translate3d(" + px + "px," + py + "px,0)";
            raf = (Math.abs(tx - px) > 0.3 || Math.abs(ty - py) > 0.3) ? requestAnimationFrame(follow) : null;
        }
        document.querySelectorAll(".project[data-img]").forEach(function (row) {
            row.addEventListener("mouseenter", function (e) {
                img.src = row.getAttribute("data-img");
                px = tx = e.clientX + 24; py = ty = e.clientY - 90;
                preview.style.transform = "translate3d(" + px + "px," + py + "px,0)";
                preview.classList.add("on");
            });
            row.addEventListener("mousemove", function (e) {
                tx = e.clientX + 24; ty = e.clientY - 90;
                if (!raf) raf = requestAnimationFrame(follow);
            });
            row.addEventListener("mouseleave", function () { preview.classList.remove("on"); });
        });
    }

    /* ---------- Design gallery filter ---------- */
    var filters = document.querySelectorAll(".filter");
    var shots = document.querySelectorAll(".shot");
    filters.forEach(function (btn) {
        btn.addEventListener("click", function () {
            var f = btn.getAttribute("data-filter");
            filters.forEach(function (b) {
                b.classList.toggle("active", b === btn);
                b.setAttribute("aria-pressed", b === btn);
            });
            shots.forEach(function (s) {
                var show = f === "all" || s.getAttribute("data-cat") === f;
                if (show) {
                    s.classList.remove("gone");
                    requestAnimationFrame(function () { s.classList.remove("hidden"); });
                } else {
                    s.classList.add("hidden");
                    setTimeout(function () { if (s.classList.contains("hidden")) s.classList.add("gone"); }, 400);
                }
            });
        });
    });

    /* ---------- Footer year ---------- */
    document.getElementById("year").textContent = now.getFullYear();
})();
