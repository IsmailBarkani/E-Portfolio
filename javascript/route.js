/* The route: a scroll-driven 3D map of the mountains around Grenoble (plain WebGL2, no dependencies).
   Without WebGL2 or JavaScript the section stays a readable list of stops. */
(function () {
    "use strict";

    var section = document.querySelector(".route");
    if (!section || !window.Float32Array) return;
    var root = document.documentElement;
    var stage = section.querySelector(".route-stage");
    var canvas = section.querySelector(".route-map");
    var intro = section.querySelector(".route-intro");
    var cards = Array.prototype.slice.call(section.querySelectorAll(".stop"));
    var flags = Array.prototype.slice.call(section.querySelectorAll(".flag"));
    var names = Array.prototype.slice.call(section.querySelectorAll(".peak-name"));
    var dateOut = section.querySelector(".route-date");
    var skip = section.querySelector(".route-skip");
    var altOut = section.querySelector(".route-alt");
    var gl = canvas.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "high-performance" });
    if (!gl) return;

    var reduceQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    var reduce = reduceQuery.matches;
    section.classList.add("is-live");

    /* ---------- Timeline, in beats. One beat is one screen of scrolling. ---------- */
    // each stop: [trail arrives, trail leaves]
    var STOPS = [[0.75, 1.45], [2.55, 3.25], [4.25, 4.95], [6.15, 7.0]];
    var BEATS = 7;
    section.style.setProperty("--beats", BEATS);
    var DATES = [[2021, 2], [2022, 2], [2025, 8], null];   // month the stop begins
    var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    // distance (km), pitch (deg), heading (deg, 90 = looking east), one per stop, after the opening view
    var CAMS = [[41, 26, 86], [15, 17, 100], [12.5, 17, 74], [11.5, 16, 106], [14, 17, 84]];
    var SURVEYED = [212, 2253, 2977, 3464];   // real altitude of each stop, in metres
    var LIFT = 1.6;   // vertical exaggeration

    function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
    function mix(a, b, t) { return a + (b - a) * t; }
    function ease(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }

    /* ---------- Data ---------- */
    var D, H, NX, NY, path = [], arcs = [], total = 0, stopArc = [0], stopAlt = [], soft = [];

    function unpack(raw) {
        D = raw; NX = raw.nx; NY = raw.ny;
        var lo = atob(raw.lo), hi = atob(raw.hi), n = NX * NY, v = new Int32Array(n);
        for (var k = 0; k < n; k++) {
            var z = lo.charCodeAt(k) | hi.charCodeAt(k) << 8;
            var d = z & 1 ? -((z + 1) >> 1) : z >> 1;
            var i = k % NX, up = k >= NX;
            v[k] = d + (i ? v[k - 1] : 0) + (up ? v[k - NX] : 0) - (i && up ? v[k - NX - 1] : 0);
        }
        H = new Float32Array(n);
        for (k = 0; k < n; k++) H[k] = v[k] * raw.step / 1000;

        raw.legs.forEach(function (leg, l) {
            for (var p = l ? 2 : 0; p < leg.length; p += 2) path.push([leg[p] / 100, leg[p + 1] / 100]);
            stopArc.push(path.length - 1);
        });
        arcs = [0];
        for (k = 1; k < path.length; k++) arcs.push(arcs[k - 1] + Math.hypot(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1]));
        total = arcs[arcs.length - 1];
        stopAlt = stopArc.map(function (q) { return height(path[q][0], path[q][1]) * 1000; });
        stopArc = stopArc.map(function (q) { return arcs[q]; });
        // a calmer version of the path for the camera to follow
        soft = path.map(function (_, q) {
            var x = 0, y = 0, w = 0, R = Math.min(24, q, path.length - 1 - q);
            for (var j = -R; j <= R; j++) { x += path[q + j][0]; y += path[q + j][1]; w++; }
            return [x / w, y / w];
        });
    }
    function cubic(a, b, c, d, t) { return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))); }
    function at(i, j) { return H[clamp(j, 0, NY - 1) * NX + clamp(i, 0, NX - 1)]; }
    function height(x, y) {
        var u = (x / D.w + 0.5) * (NX - 1), v = (y / D.h + 0.5) * (NY - 1);
        var i = Math.floor(u), j = Math.floor(v), r = [];
        for (var q = -1; q < 3; q++) r.push(cubic(at(i - 1, j + q), at(i, j + q), at(i + 1, j + q), at(i + 2, j + q), u - i));
        return cubic(r[0], r[1], r[2], r[3], v - j);
    }
    function along(list, s) {
        var a = 0, b = arcs.length - 1;
        while (b - a > 1) { var m = (a + b) >> 1; if (arcs[m] <= s) a = m; else b = m; }
        var t = clamp((s - arcs[a]) / ((arcs[b] - arcs[a]) || 1), 0, 1);
        return [mix(list[a][0], list[b][0], t), mix(list[a][1], list[b][1], t)];
    }

    /* ---------- GL ---------- */
    var land, line, mesh, trail, rivers, colors;

    var LAND_VS = "#version 300 es\nprecision highp float;layout(location=0) in vec3 p;layout(location=1) in vec3 n;uniform mat4 vp;uniform float lift;uniform vec3 eye;out vec3 P;out vec3 N;out float dist;" +
        "void main(){P=p;N=n;vec3 w=vec3(p.x,p.y*lift,p.z);dist=distance(w,eye);gl_Position=vp*vec4(w,1.);}";
    var LAND_FS = "#version 300 es\nprecision highp float;in vec3 P;in vec3 N;in float dist;out vec4 o;uniform vec3 paper,forest,ct,cti,ink,sun;uniform vec2 half_;uniform float night,fog,px;" +
        "float ln(float h,float st,float w){float f=h/st;float d=abs(fract(f-.5)-.5)/max(fwidth(f),1e-5);return 1.-smoothstep(w-.5,w+.5,d);}" +
        "void main(){vec3 n=normalize(N);float h=P.y;" +
        "float wood=smoothstep(.24,.42,h)*(1.-smoothstep(1.45,1.95,h+.25*(1.-n.y)));" +
        "vec3 c=mix(paper,forest,wood*.95);" +
        "float l=dot(n,normalize(sun));float flat_=dot(vec3(0.,1.,0.),normalize(sun));float s=l-flat_;" +
        "c=mix(c,ink,clamp(-s,0.,1.)*mix(.46,.0,night));c=mix(c,vec3(0.),clamp(-s,0.,1.)*.5*night);c=mix(c,mix(vec3(1.),cti,night),clamp(s,0.,1.)*mix(.7,.6,night));" +
        "float steep=smoothstep(.0004,.003,1.-n.y);float dense=steep*(1.-smoothstep(.22,.6,fwidth(h/.1)));" +
        "c=mix(c,ct,ln(h,.1,.55*px)*.62*dense);" +
        "float dense5=steep*(1.-smoothstep(.25,.7,fwidth(h/.5)));c=mix(c,cti,ln(h,.5,.95*px)*.85*dense5);" +
        "vec2 e=half_-abs(P.xz);float edge=smoothstep(0.,3.5,min(e.x,e.y));" +
        "float f=1.-exp(-pow(dist/fog,3.));c=mix(paper,c,edge*(1.-f));o=vec4(c,1.);}";
    var LINE_VS = "#version 300 es\nprecision highp float;layout(location=0) in vec3 a;layout(location=1) in vec3 b;layout(location=2) in vec3 c;layout(location=3) in vec2 k;uniform mat4 vp;uniform float lift,wide,up,bias;uniform vec2 view;uniform vec3 eye;out float s;out float side;out float dist;" +
        "vec4 q(vec3 p){return vp*vec4(p.x,p.y*lift+up,p.z,1.);}" +
        "void main(){vec4 A=q(a),B=q(b),C=q(c);vec2 d=C.xy/max(C.w,.01)-A.xy/max(A.w,.01);d*=view;d=length(d)<1e-4?vec2(1.,0.):normalize(d);vec2 n=vec2(-d.y,d.x);" +
        "B.xy+=n*k.x*wide/view*B.w;B.z-=bias*B.w;s=k.y;side=k.x;dist=distance(vec3(b.x,b.y*lift,b.z),eye);gl_Position=B;}";
    var LINE_FS = "#version 300 es\nprecision highp float;in float s;in float side;in float dist;out vec4 o;uniform vec3 color;uniform float head,wide,unknown,fog;uniform vec2 dash,half_;" +
        "void main(){if(s>head)discard;vec2 D=s>unknown?vec2(dash.x*.42,dash.y):dash;if(D.y>0.&&mod(s,D.x+D.y)>D.x)discard;" +
        "float a=1.-smoothstep(1.-1.6/wide,1.,abs(side));float f=exp(-pow(dist/fog,3.));o=vec4(color,a*f);}";

    function program(vs, fs) {
        var p = gl.createProgram();
        [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (x) {
            var s = gl.createShader(x[0]); gl.shaderSource(s, x[1]); gl.compileShader(s);
            if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
            gl.attachShader(p, s);
        });
        gl.linkProgram(p);
        var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
        for (var i = 0; i < n; i++) { var name = gl.getActiveUniform(p, i).name; u[name] = gl.getUniformLocation(p, name); }
        return { p: p, u: u };
    }
    function buffer(target, data) { var b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); return b; }

    function buildLand() {
        var k = Math.min(window.innerWidth, window.innerHeight) > 700 ? 2 : 1;
        var nx = (NX - 1) * k + 1, ny = (NY - 1) * k + 1, dx = D.w / (nx - 1), dy = D.h / (ny - 1);
        var h = new Float32Array(nx * ny), v = new Float32Array(nx * ny * 6), i, j, q = 0;
        for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) h[q++] = height(-D.w / 2 + i * dx, -D.h / 2 + j * dy);
        q = 0;
        for (j = 0; j < ny; j++) for (i = 0; i < nx; i++) {
            var l = h[j * nx + Math.max(i - 1, 0)], r = h[j * nx + Math.min(i + 1, nx - 1)];
            var t = h[Math.max(j - 1, 0) * nx + i], b = h[Math.min(j + 1, ny - 1) * nx + i];
            var ax = (l - r) * LIFT / (2 * dx), az = (t - b) * LIFT / (2 * dy), m = 1 / Math.hypot(ax, 1, az);
            v[q++] = -D.w / 2 + i * dx; v[q++] = h[j * nx + i]; v[q++] = -D.h / 2 + j * dy;
            v[q++] = ax * m; v[q++] = m; v[q++] = az * m;
        }
        var ix = new Uint32Array((nx - 1) * (ny - 1) * 6); q = 0;
        for (j = 0; j < ny - 1; j++) for (i = 0; i < nx - 1; i++) {
            var a = j * nx + i;
            ix[q++] = a; ix[q++] = a + nx; ix[q++] = a + 1; ix[q++] = a + 1; ix[q++] = a + nx; ix[q++] = a + nx + 1;
        }
        var vao = gl.createVertexArray(); gl.bindVertexArray(vao);
        buffer(gl.ARRAY_BUFFER, v); buffer(gl.ELEMENT_ARRAY_BUFFER, ix);
        gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
        gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
        return { vao: vao, n: ix.length };
    }
    function buildLines(lists) {
        var v = [], ix = [], base = 0;
        lists.forEach(function (pts) {
            var s = 0, p3 = pts.map(function (p) { return [p[0], height(p[0], p[1]), p[1]]; });
            p3.forEach(function (p, i) {
                var a = p3[Math.max(i - 1, 0)], c = p3[Math.min(i + 1, p3.length - 1)];
                if (i) s += Math.hypot(p[0] - a[0], p[2] - a[2]);
                [-1, 1].forEach(function (sd) { v.push(a[0], a[1], a[2], p[0], p[1], p[2], c[0], c[1], c[2], sd, s); });
                if (i) { var b = base + i * 2; ix.push(b - 2, b - 1, b, b, b - 1, b + 1); }
            });
            base += pts.length * 2;
        });
        var vao = gl.createVertexArray(); gl.bindVertexArray(vao);
        buffer(gl.ARRAY_BUFFER, new Float32Array(v)); buffer(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(ix));
        [[3, 0], [3, 12], [3, 24], [2, 36]].forEach(function (x, i) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, x[0], gl.FLOAT, false, 44, x[1]); });
        return { vao: vao, n: ix.length };
    }
    function readColors() {
        var cs = getComputedStyle(root);
        function hex(name) {
            var c = parseInt(cs.getPropertyValue(name).trim().slice(1), 16);
            return [(c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255];
        }
        colors = { paper: hex("--paper"), ink: hex("--ink"), forest: hex("--forest"), ct: hex("--contour"), cti: hex("--contour-i"), water: hex("--water"), trail: hex("--trail"), night: root.getAttribute("data-theme") === "dark" ? 1 : 0 };
    }
    function buildGL() {
        land = program(LAND_VS, LAND_FS); line = program(LINE_VS, LINE_FS);
        mesh = buildLand(); trail = buildLines([path]);
        rivers = buildLines(D.rivers.map(function (r) { var o = []; for (var i = 0; i < r.length; i += 2) o.push([r[i] / 100, r[i + 1] / 100]); return o; }));
        gl.bindVertexArray(null);
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    }

    /* ---------- Camera ---------- */
    var W = 1, Hh = 1, dpr = 1, narrow = false, vp = new Float32Array(16), eye = [0, 0, 0];

    function headArc(t) {   // how far the trail has been walked at beat t
        for (var i = 0; i < STOPS.length; i++) {
            if (t < STOPS[i][0]) return i ? mix(stopArc[i - 1], stopArc[i], ease((t - STOPS[i - 1][1]) / (STOPS[i][0] - STOPS[i - 1][1]))) : 0;
            if (t <= STOPS[i][1]) return stopArc[i];
        }
        return total;
    }
    function camera(t) {
        var dist, pitch, yaw, tx, ty, k, i;
        var first = STOPS[0][0];
        if (reduce) {
            dist = 50; pitch = 36; yaw = 88; tx = -2; ty = 2.5;
        } else {
            k = ease(t / first);
            var leg = 0, f = 0;
            for (i = 0; i < STOPS.length; i++) if (t >= STOPS[i][0]) { leg = i; f = i < STOPS.length - 1 ? ease((t - STOPS[i][1]) / (STOPS[i + 1][0] - STOPS[i][1])) : 0; }
            var A = CAMS[leg + 1], B = CAMS[Math.min(leg + 2, CAMS.length - 1)], bump = Math.sin(Math.PI * f);
            dist = mix(A[0], B[0], f) + bump * 5; pitch = mix(A[1], B[1], f) + bump * 7; yaw = mix(A[2], B[2], f);
            yaw += (t - STOPS[leg][0]) * 5 * (1 - f);   // a slow drift while standing at a stop
            if (f >= 1) yaw = B[2];
            var p = along(soft, headArc(t)); tx = p[0]; ty = p[1];
            if (k < 1) {
                dist = mix(CAMS[0][0], A[0], k); pitch = mix(CAMS[0][1], A[1], k); yaw = mix(CAMS[0][2], A[2], k);
                tx = mix(-4, tx, k); ty = mix(1.5, ty, k);
            }
        }
        var aspect = W / Hh;
        if (aspect < 1) dist *= mix(1.5, reduce || t < first ? 1.75 : 1.25, 1);
        var tz = height(tx, ty) * LIFT + (reduce ? 0 : 0.5);
        var cp = Math.cos(pitch * Math.PI / 180), sp = Math.sin(pitch * Math.PI / 180), a = yaw * Math.PI / 180;
        var fw = [Math.sin(a) * cp, -sp, -Math.cos(a) * cp];   // heading: 90 looks toward +x (east)
        eye = [tx - fw[0] * dist, tz - fw[1] * dist, ty - fw[2] * dist];
        var ground = height(clamp(eye[0], -D.w / 2, D.w / 2), clamp(eye[2], -D.h / 2, D.h / 2)) * LIFT + 0.7;
        if (eye[1] < ground) eye[1] = ground;
        fw = [tx - eye[0], tz - eye[1], ty - eye[2]];
        var m = Math.hypot(fw[0], fw[1], fw[2]); fw = [fw[0] / m, fw[1] / m, fw[2] / m];
        var r = [-fw[2], 0, fw[0]]; m = Math.hypot(r[0], r[2]); r = [r[0] / m, 0, r[2] / m];
        var u = [r[1] * fw[2] - r[2] * fw[1], r[2] * fw[0] - r[0] * fw[2], r[0] * fw[1] - r[1] * fw[0]];
        var foc = 1 / Math.tan((narrow ? 46 : 36) * Math.PI / 360), n = 0.3, z = 160;
        // shift the optical centre so the active flag clears the card
        var sx = narrow ? 0 : 0.24, sy = narrow ? mix(-0.12, 0.3, reduce ? (t < first - 0.22 ? 0 : 1) : ease(t / first)) : -0.06;
        function row(v, s) { return [v[0] * s, v[1] * s, v[2] * s, -(v[0] * eye[0] + v[1] * eye[1] + v[2] * eye[2]) * s]; }
        var X = row(r, foc / aspect), Y = row(u, foc), F = row(fw, 1), c = (z + n) / (z - n), d = -2 * z * n / (z - n);
        for (i = 0; i < 4; i++) {
            vp[i * 4] = X[i] + sx * F[i]; vp[i * 4 + 1] = Y[i] + sy * F[i];
            vp[i * 4 + 2] = c * F[i] + (i === 3 ? d : 0); vp[i * 4 + 3] = F[i];
        }
    }
    function project(x, h, y) {
        var w = vp[3] * x + vp[7] * h + vp[11] * y + vp[15];
        return { x: ((vp[0] * x + vp[4] * h + vp[8] * y + vp[12]) / w * 0.5 + 0.5) * W, y: (0.5 - (vp[1] * x + vp[5] * h + vp[9] * y + vp[13]) / w * 0.5) * Hh, w: w };
    }
    function hidden(x, h, y) {   // is there a mountain between the camera and this point?
        for (var i = 1; i < 40; i++) {
            var k = i / 42, px = mix(x, eye[0], k), py = mix(y, eye[2], k);
            if (Math.abs(px) > D.w / 2 || Math.abs(py) > D.h / 2) return false;
            if (height(px, py) * LIFT > mix(h, eye[1], k) + 0.05) return true;
        }
        return false;
    }

    /* ---------- Draw ---------- */
    function drawLine(o, color, wide, head, dash, unknown, bias) {
        var u = line.u;
        gl.uniform3fv(u.color, color); gl.uniform1f(u.wide, wide * dpr); gl.uniform1f(u.head, head);
        gl.uniform2fv(u.dash, dash); gl.uniform1f(u.unknown, unknown); gl.uniform1f(u.bias, bias);
        gl.bindVertexArray(o.vao); gl.drawElements(gl.TRIANGLES, o.n, gl.UNSIGNED_INT, 0);
    }
    function draw(t) {
        camera(t);
        var head = headArc(t), far = reduce || t < STOPS[0][0] ? mix(95, 62, reduce ? 0 : ease(t / STOPS[0][0])) : 62, c = colors, u = land.u;
        if (W < Hh) far *= 1.5;
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(c.paper[0], c.paper[1], c.paper[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.useProgram(land.p); gl.disable(gl.BLEND);
        gl.uniformMatrix4fv(u.vp, false, vp); gl.uniform1f(u.lift, LIFT); gl.uniform3fv(u.eye, eye);
        gl.uniform3fv(u.paper, c.paper); gl.uniform3fv(u.forest, c.forest); gl.uniform3fv(u.ct, c.ct); gl.uniform3fv(u.cti, c.cti); gl.uniform3fv(u.ink, c.ink);
        var day = mix(-0.9, 0.5, clamp(t / BEATS, 0, 1));   // the light moves round as the route goes on
        gl.uniform3f(u.sun, Math.sin(day) * 0.9, 0.75, -Math.cos(day) * 0.9);
        gl.uniform2f(u.half_, D.w / 2, D.h / 2); gl.uniform1f(u.night, c.night); gl.uniform1f(u.fog, far); gl.uniform1f(u.px, dpr);
        gl.bindVertexArray(mesh.vao); gl.drawElements(gl.TRIANGLES, mesh.n, gl.UNSIGNED_INT, 0);

        u = line.u; gl.useProgram(line.p); gl.enable(gl.BLEND); gl.depthMask(false);
        gl.uniformMatrix4fv(u.vp, false, vp); gl.uniform1f(u.lift, LIFT); gl.uniform2f(u.view, canvas.width, canvas.height);
        gl.uniform3fv(u.eye, eye); gl.uniform1f(u.fog, far);
        gl.uniform1f(u.up, 0.03);
        drawLine(rivers, c.water, narrow ? 2.4 : 3.4, 1e9, [1, 0], 1e9, 0.0004);
        gl.uniform1f(u.up, 0.05);
        if (head > 0) {
            drawLine(trail, c.paper, narrow ? 7 : 9, head, [1, 0], 1e9, 0.0012);
            drawLine(trail, c.trail, narrow ? 4 : 5, head, [0.42, 0.2], stopArc[2], 0.0014);
        }
        gl.depthMask(true);
        overlay(t, head);
    }

    /* ---------- Flags, names and cards over the map ---------- */
    var shown = -2, dwell = 0, counted = {};
    // Anonymous visit count: a stop counts once, and only if the visitor pauses there
    var STOP_IDS = ["internship", "eviden", "criteo", "next-adventure"];
    function countStop(i) {
        if (counted[i] || !window.goatcounter || !window.goatcounter.count) return;
        counted[i] = true;
        window.goatcounter.count({ path: "flag-" + (i + 1) + "-" + STOP_IDS[i], title: "Reached flag " + (i + 1) + ": " + STOP_IDS[i], event: true });
    }
    function place(el, p, on) {
        el.style.transform = "translate(" + p.x.toFixed(1) + "px," + p.y.toFixed(1) + "px)";
        el.classList.toggle("is-on", on);
    }
    function overlay(t, head) {
        var active = -1, spots = [];
        flags.forEach(function (f, i) {
            var q = along(path, stopArc[i]), h = height(q[0], q[1]) * LIFT + 0.04, p = project(q[0], h, q[1]);
            var reached = head >= stopArc[i] - 0.05 && t >= STOPS[i][0] - 0.12;
            var on = reached && p.w > 0.5 && !hidden(q[0], h + 0.15, q[1]), size = clamp(14 / p.w, reduce && !narrow ? 0.9 : 0.5, reduce && narrow ? 0.6 : 1);
            place(f, p, on); spots.push(on ? { x: p.x, y: p.y, s: size } : null);
            var leave = i === STOPS.length - 1 ? 99 : STOPS[i][1] + 0.22;
            if (t >= STOPS[i][0] - 0.12 && t < leave) active = i;
            f.style.setProperty("--s", size.toFixed(3));
        });
        // names give way to flags, cards, the readout and each other, in document order
        var taken = [], box = stage.getBoundingClientRect();
        [active >= 0 ? cards[active] : t < STOPS[0][0] - 0.1 ? intro : null, dateOut.parentNode, skip].forEach(function (el) {
            if (!el) return;
            var q = el.getBoundingClientRect(); taken.push([q.left - box.left, q.top - box.top, q.right - box.left, q.bottom - box.top]);
        });
        spots.forEach(function (g) { if (g) taken.push([g.x - 20, g.y - 135 * g.s, g.x + 100 * g.s + 20, g.y + 8]); });
        names.forEach(function (n) {
            var x = +n.dataset.x, y = +n.dataset.y, h = height(x, y) * LIFT + 0.1, p = project(x, h, y);
            var half = n.firstChild.nodeValue.length * 4.2 + 6, me = [p.x - half, p.y - 44, p.x + half, p.y + 6];
            var ok = p.w > 1 && p.w < (W < Hh ? 110 : 62) && me[0] > 4 && me[2] < W - 4 && me[1] > 4 && p.y < Hh && !hidden(x, h + 0.2, y) &&
                !taken.some(function (q) { return me[0] < q[2] && me[2] > q[0] && me[1] < q[3] && me[3] > q[1]; });
            if (ok) taken.push(me);
            place(n, p, ok);
        });
        if (active !== shown) {
            shown = active;
            clearTimeout(dwell);
            if (active >= 0) dwell = setTimeout(countStop, 1200, active);
            cards.forEach(function (c, i) { c.classList.toggle("is-on", i === active); });
            flags.forEach(function (f, i) { f.classList.toggle("is-active", i === active); });
        }
        intro.classList.toggle("is-on", t < STOPS[0][0] - 0.22);

        var here = along(path, head);
        // the grid rounds sharp summits down, so ease to the surveyed height next to each stop
        var alt = height(here[0], here[1]) * 1000;
        stopArc.forEach(function (a, i) { alt += (SURVEYED[i] - stopAlt[i]) * Math.exp(-Math.pow(head - a, 2)); });
        altOut.textContent = Math.round(alt).toLocaleString("en") + " m";
        dateOut.textContent = dateAt(t);
        section.classList.toggle("is-walking", t > STOPS[0][0] - 0.3);
    }
    function dateAt(t) {
        var now = new Date(), end = now.getFullYear() * 12 + now.getMonth();
        function idx(i) { return DATES[i][0] * 12 + DATES[i][1]; }
        var m = idx(0);
        if (t > STOPS[2][1] + 0.1) return "What comes next";
        for (var i = 0; i < 3; i++) {
            if (t >= STOPS[i][0]) m = idx(i);
            if (i < 2 && t > STOPS[i][1] && t < STOPS[i + 1][0]) m = Math.round(mix(idx(i), idx(i + 1), ease((t - STOPS[i][1]) / (STOPS[i + 1][0] - STOPS[i][1]))));
        }
        if (t >= STOPS[2][0]) m = Math.round(mix(idx(2), end, clamp((t - STOPS[2][0]) / (STOPS[2][1] - STOPS[2][0]), 0, 1)));
        return MONTHS[m % 12] + " " + Math.floor(m / 12);
    }

    /* Flags ripple while they are on screen */
    var cloths = flags.map(function (f) { return f.querySelector(".cloth"); });
    function ripple(time) {
        cloths.forEach(function (c, i) {
            if (!flags[i].classList.contains("is-on") && c.hasAttribute("data-set")) return;
            var top = [], bottom = [];
            for (var k = 0; k <= 8; k++) {
                var x = 4 + k * 10.5, y = reduce ? 0 : Math.sin(k * 0.75 - time / 260 + i) * k * 0.42;
                top.push(x + " " + (6 + y).toFixed(2)); bottom.unshift(x + " " + (50 + y).toFixed(2));
            }
            c.setAttribute("d", "M" + top.join("L") + "L" + bottom.join("L") + "Z"); c.setAttribute("data-set", "");
        });
    }

    /* ---------- Loop: runs only while the map is on screen ---------- */
    var cur = -1, visible = false, dirty = true, raf = 0, last = 0, ready = false;
    function wanted() {
        var r = section.getBoundingClientRect(), top = parseFloat(getComputedStyle(stage).top) || 0;
        return clamp((top - r.top) / (r.height - stage.offsetHeight), 0, 1) * BEATS;
    }
    function tick(time) {
        raf = 0;
        if (!visible || !ready) return;
        var goal = wanted(), dt = Math.min(64, time - last || 16); last = time;
        if (cur < 0 || reduce) { if (cur !== goal) dirty = true; cur = goal; } else cur += (goal - cur) * (1 - Math.exp(-dt / 130));
        if (Math.abs(goal - cur) < 0.0004) cur = goal; else dirty = true;
        if (dirty) { dirty = false; draw(cur); if (cur !== goal) dirty = true; }
        ripple(time);
        if (!reduce || dirty) wake();
    }
    function wake() { if (!raf) raf = requestAnimationFrame(tick); }
    function resize() {
        W = stage.clientWidth; Hh = stage.clientHeight; narrow = W <= 820;
        dpr = Math.min(window.devicePixelRatio || 1, narrow ? 1.75 : 2);
        var w = Math.round(W * dpr), h = Math.round(Hh * dpr);
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        dirty = true; wake();
    }
    function start() {
        try { unpack(window.ROUTE_DATA); readColors(); buildGL(); } catch (e) { fail(); return; }
        ready = true; section.classList.add("is-ready"); resize();
    }
    function fail() { section.classList.remove("is-live"); visible = false; }

    function load() {
        var s = document.createElement("script");
        s.src = section.getAttribute("data-terrain"); s.onload = start; s.onerror = fail;
        document.head.appendChild(s);
    }
    if (document.readyState === "complete") load(); else window.addEventListener("load", load);

    new IntersectionObserver(function (en) { visible = en[0].isIntersecting; dirty = true; last = 0; if (visible) wake(); }, { rootMargin: "100px" }).observe(section);
    window.addEventListener("scroll", wake, { passive: true });
    new ResizeObserver(resize).observe(stage);
    new MutationObserver(function () { readColors(); dirty = true; wake(); }).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    if (reduceQuery.addEventListener) reduceQuery.addEventListener("change", function () { reduce = reduceQuery.matches; dirty = true; wake(); });
    canvas.addEventListener("webglcontextlost", function (e) { e.preventDefault(); ready = false; });
    canvas.addEventListener("webglcontextrestored", function () { buildGL(); ready = true; dirty = true; wake(); });

    // Tabbing into a stop walks the map to it
    cards.forEach(function (c, i) {
        c.addEventListener("focusin", function () {
            if (!section.classList.contains("is-live") || c.classList.contains("is-on")) return;
            var top = parseFloat(getComputedStyle(stage).top) || 0;
            window.scrollTo({ top: section.getBoundingClientRect().top + window.scrollY - top + (section.offsetHeight - stage.offsetHeight) * (STOPS[i][0] + 0.25) / BEATS, behavior: "instant" });
        });
    });

    /* ---------- The last flag: the visitor names the next stop ---------- */
    var form = section.querySelector(".next-form");
    if (form) {
        var field = form.querySelector("input"), tag = flags[flags.length - 1].querySelector("b"), blank = tag.textContent;
        var name = function () { tag.textContent = field.value.trim() || blank; };
        field.addEventListener("input", name);
        form.addEventListener("click", function (e) {
            var b = e.target.closest("[data-idea]");
            if (b) { field.value = b.getAttribute("data-idea"); name(); field.focus({ preventScroll: true }); }
        });
        form.addEventListener("submit", function (e) {
            e.preventDefault();
            var idea = field.value.trim();
            window.location.href = "mailto:" + form.getAttribute("data-to") + "?subject=" + encodeURIComponent("Your next adventure" + (idea ? ": " + idea : "")) +
                "&body=" + encodeURIComponent("Hi Ismail,\n\nI followed your route to the last flag." + (idea ? " For the next stop, I'd suggest: " + idea + "." : "") + "\n\n");
        });
    }
})();
