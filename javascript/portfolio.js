/* Ismail Barkani · portfolio interactions (no dependencies).
   Everything here is an enhancement: the page reads fully without it. */
(function () {
    "use strict";

    var root = document.documentElement;
    var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    var T = {
        months: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
        mo: function (n) { return n + (n === 1 ? " month" : " months"); },
        yrmo: function (y, m) { return y + (y > 1 ? " years" : " year") + (m ? " " + m + (m > 1 ? " months" : " month") : ""); },
        current: "current",
        hands: function (n) { return n + " months hands-on"; },
        night: "Switch to night map",
        day: "Switch to day map",
        menu: "Menu", close: "Close",
        phase: { grad: "Graduation project, Eviden", study: "Master, ENSIMAG", eviden: "DevOps Engineer, Eviden", criteo: "Senior SRE, Criteo" },
        locale: "en-GB"
    };

    /* ---------- Theme: day map / night map ---------- */
    var themeBtn = document.querySelector(".theme");
    function setTheme(t) {
        root.setAttribute("data-theme", t);
        if (themeBtn) themeBtn.setAttribute("aria-label", t === "dark" ? T.day : T.night);
    }
    setTheme(root.getAttribute("data-theme") || "light");
    if (themeBtn) themeBtn.addEventListener("click", function () {
        var next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
        setTheme(next);
        try { localStorage.setItem("theme", next); } catch (e) { /* storage unavailable */ }
    });

    /* ---------- Elevation profile: one bar per month since March 2021 ---------- */
    var START = 2021 * 12 + 2; // March 2021, as a month index
    var stages = [
        { id: "grad", from: START, to: 2021 * 12 + 8, climbs: true },
        { id: "study", from: 2021 * 12 + 9, to: 2022 * 12 + 1, climbs: false },
        { id: "eviden", from: 2022 * 12 + 2, to: 2025 * 12 + 7, climbs: true },
        { id: "criteo", from: 2025 * 12 + 8, to: Infinity, climbs: true }
    ];
    var now = new Date();
    var END = now.getFullYear() * 12 + now.getMonth();
    var bars = document.getElementById("bars");
    var readout = document.getElementById("readout");
    var hero = document.querySelector(".hero");
    var months = [];
    var climbed = 0;

    function stageOf(k) {
        for (var i = 0; i < stages.length; i++) if (k >= stages[i].from && k <= stages[i].to) return stages[i];
        return stages[stages.length - 1];
    }
    for (var k = START; k <= END; k++) {
        var st = stageOf(k);
        if (st.climbs) climbed++;
        months.push({ k: k, stage: st.id, climbed: climbed });
    }
    var total = climbed;
    var criteoMonths = END - stages[3].from + 1;

    function label(k) { return T.months[k % 12] + " " + Math.floor(k / 12); }
    var defaultReadout = label(START) + " – " + label(END) + " · " + T.hands(total);

    if (bars && months.length) {
        var frag = document.createDocumentFragment();
        months.forEach(function (m, i) {
            var b = document.createElement("i");
            b.className = "b-" + m.stage;
            b.style.setProperty("--h", Math.max(6, Math.round(m.climbed / total * 100)) + "%");
            b.style.setProperty("--d", (0.4 + i * 0.012).toFixed(3) + "s");
            frag.appendChild(b);
        });
        bars.appendChild(frag);
        readout.textContent = defaultReadout;
        var phases = document.getElementById("phases");
        if (phases) phases.style.setProperty("--criteo-m", criteoMonths + "fr");
    }

    /* Criteo duration, kept current */
    Array.prototype.forEach.call(document.querySelectorAll("[data-since]"), function (el) {
        var p = el.getAttribute("data-since").split("-");
        var n = END - (+p[0] * 12 + (+p[1] - 1)) + 1;
        var y = Math.floor(n / 12), m = n % 12;
        el.textContent = (y ? T.yrmo(y, m) : T.mo(n)) + " · " + T.current;
    });

    /* ---------- Linked highlight across trail, legend and profile ---------- */
    var lit = null;
    function activate(id) {
        if (!hero) return;
        if (id) hero.setAttribute("data-active", id); else hero.removeAttribute("data-active");
    }
    if (hero) {
        Array.prototype.forEach.call(hero.querySelectorAll("[data-stage]"), function (el) {
            var id = el.getAttribute("data-stage");
            el.addEventListener("pointerenter", function () { activate(id); });
            el.addEventListener("pointerleave", function () { activate(null); });
            el.addEventListener("focus", function () { activate(id); });
            el.addEventListener("blur", function () { activate(null); });
        });
    }
    if (bars) {
        var pick = function (e) {
            var r = bars.getBoundingClientRect();
            var i = Math.min(months.length - 1, Math.max(0, Math.floor((e.clientX - r.left) / r.width * months.length)));
            var m = months[i];
            if (lit) lit.classList.remove("is-on");
            lit = bars.children[i];
            lit.classList.add("is-on");
            activate(m.stage);
            readout.textContent = label(m.k) + " · " + T.phase[m.stage] + " · " + T.hands(m.climbed);
        };
        bars.addEventListener("pointermove", pick);
        bars.addEventListener("pointerdown", pick);
        bars.addEventListener("pointerleave", function () {
            if (lit) lit.classList.remove("is-on");
            lit = null;
            activate(null);
            readout.textContent = defaultReadout;
        });
    }

    /* Graphic scale: the width of twelve bars */
    var yearBar = document.getElementById("year-bar");
    function sizeScale() {
        if (yearBar && bars && months.length) yearBar.style.setProperty("--year", (bars.clientWidth * 12 / months.length).toFixed(1) + "px");
    }
    sizeScale();
    window.addEventListener("resize", sizeScale);

    /* On phones, frame the map tighter on the route so its labels stay legible */
    var map = document.querySelector(".map");
    var narrow = window.matchMedia("(max-width: 640px)");
    function frameMap() {
        if (map) map.setAttribute("viewBox", narrow.matches ? "720 120 900 740" : "540 110 1060 760");
    }
    frameMap();
    if (narrow.addEventListener) narrow.addEventListener("change", frameMap);

    /* ---------- Start the survey animation once layout is ready ---------- */
    requestAnimationFrame(function () {
        requestAnimationFrame(function () { root.classList.add("ready"); });
    });

    /* ---------- Mobile menu ---------- */
    var menuBtn = document.querySelector(".menu");
    var nav = document.getElementById("nav");
    function setMenu(open, returnFocus) {
        nav.classList.toggle("open", open);
        menuBtn.setAttribute("aria-expanded", String(open));
        menuBtn.textContent = open ? T.close : T.menu;
        if (open) { var first = nav.querySelector("a"); if (first) first.focus(); }
        else if (returnFocus) menuBtn.focus();
    }
    if (menuBtn && nav) {
        menuBtn.addEventListener("click", function () { setMenu(!nav.classList.contains("open"), false); });
        nav.addEventListener("click", function (e) { if (e.target.closest("a")) setMenu(false, false); });
        document.addEventListener("keydown", function (e) {
            if (e.key === "Escape" && nav.classList.contains("open")) setMenu(false, true);
        });
        document.addEventListener("click", function (e) {
            if (nav.classList.contains("open") && !nav.contains(e.target) && !menuBtn.contains(e.target)) setMenu(false, false);
        });
    }

    /* ---------- Scroll spy ---------- */
    if (nav && "IntersectionObserver" in window) {
        var links = Array.prototype.filter.call(nav.querySelectorAll("a[href^='#']"), function (a) { return a.getAttribute("href").length > 1; });
        var byId = {};
        links.forEach(function (a) { byId[a.getAttribute("href").slice(1)] = a; });
        var spy = new IntersectionObserver(function (entries) {
            entries.forEach(function (en) {
                if (!en.isIntersecting) return;
                links.forEach(function (a) { a.removeAttribute("aria-current"); });
                var a = byId[en.target.id];
                if (a) a.setAttribute("aria-current", "true");
            });
        }, { rootMargin: "-45% 0px -50% 0px" });
        document.querySelectorAll("main section[id]").forEach(function (s) { spy.observe(s); });
    }

    /* ---------- Copy email ---------- */
    Array.prototype.forEach.call(document.querySelectorAll(".copy"), function (btn) {
        var original = btn.textContent;
        btn.addEventListener("click", function () {
            var text = btn.getAttribute("data-copy");
            var done = function () {
                btn.textContent = btn.getAttribute("data-done");
                setTimeout(function () { btn.textContent = original; }, 2000);
            };
            if (navigator.clipboard && window.isSecureContext) {
                navigator.clipboard.writeText(text).then(done, function () { window.location.href = "mailto:" + text; });
            } else {
                var ta = document.createElement("textarea");
                ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
                document.body.appendChild(ta); ta.select();
                try { document.execCommand("copy"); done(); } catch (e) { /* leave the mailto link as the fallback */ }
                document.body.removeChild(ta);
            }
        });
    });

    /* ---------- "Map revised": the page's real last-modified date ---------- */
    var rev = document.getElementById("revised");
    if (rev && document.lastModified) {
        var d = new Date(document.lastModified);
        if (!isNaN(d)) {
            rev.textContent = new Intl.DateTimeFormat(T.locale, { month: "long", year: "numeric" }).format(d);
            rev.setAttribute("datetime", d.toISOString().slice(0, 10));
        }
    }

    if (reduce) root.classList.add("reduced");
})();
