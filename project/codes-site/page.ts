/** The one page of the code site. Its script is allowed by nonce only (see index.ts). */
const STYLE = `
body{margin:0;font:16px/1.6 system-ui,"Segoe UI",Tahoma,sans-serif;background:#f6f4ef;color:#1d1b17}
main{max-width:520px;margin:0 auto;padding:24px 16px}
h1{font-size:22px;margin:0 0 12px}
section{background:#fff;border:1px solid #e2ddd2;border-radius:12px;padding:18px;margin-bottom:16px}
label{display:block;margin:10px 0 4px;font-weight:600}
input{width:100%;box-sizing:border-box;padding:10px;font:inherit;border:1px solid #bdb6a6;border-radius:8px}
button{font:inherit;padding:10px 16px;border-radius:8px;border:1px solid #6b655a;background:#fff;cursor:pointer;margin-top:12px}
button.primary{background:#1d1b17;color:#fff;border-color:#1d1b17}
button:disabled{opacity:.5;cursor:default}
.warn{background:#fff4e5;border:1px solid #e8b865;border-radius:8px;padding:10px;margin:10px 0}
.error{color:#a12626;font-weight:600}
table{width:100%;border-collapse:collapse;margin-top:12px}
td,th{border-bottom:1px solid #e2ddd2;padding:6px;text-align:right}
select{width:100%;box-sizing:border-box;padding:10px;font:inherit;border:1px solid #bdb6a6;border-radius:8px;background:#fff}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px;margin-top:12px}
.card{border:1px dashed #bdb6a6;border-radius:8px;padding:8px;text-align:center;break-inside:avoid}
.card canvas{width:100%;height:auto}
.card button{margin-top:4px;padding:6px 12px}
@media print{body{background:#fff}main{max-width:none;padding:0}section:not(.sheet),.sheet button,.sheet h2,.sheet p{display:none}section.sheet{border:0;padding:0}.cards{grid-template-columns:repeat(3,1fr)}}
`;

const SCRIPT = `
(function () {
  var app = document.getElementById("app");
  function el(tag, attrs, kids) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (attrs[k] === null) return;
      if (k === "onsubmit") node.addEventListener("submit", attrs[k]);
      else if (k === "onclick") node.addEventListener("click", attrs[k]);
      else if (k === "text") node.textContent = attrs[k];
      else node.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { node.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return node;
  }
  function api(path, body) {
    var init = { method: body === undefined ? "GET" : "POST", credentials: "same-origin", cache: "no-store", headers: {} };
    if (body !== undefined) { init.headers["Content-Type"] = "application/json"; init.body = JSON.stringify(body); }
    return fetch(path, init).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) throw new Error(d.error || "تعذّر إكمال الطلب.");
        return d;
      });
    });
  }
  function errorLine(text) { return el("p", { "class": "error", role: "alert" }, [text]); }
  function rules() {
    return "من 6 إلى 26 حرفًا، ويحتوي على حرف ورقم ورمز (مثل ! أو @)، بدون مسافات.";
  }
  function renderSetup(note) {
    var p1 = el("input", { type: "password", id: "p1", autocomplete: "new-password", maxlength: "26" });
    var p2 = el("input", { type: "password", id: "p2", autocomplete: "new-password", maxlength: "26" });
    var out = el("p", { role: "status" });
    var form = el("form", { onsubmit: function (e) {
      e.preventDefault();
      if (p1.value !== p2.value) { out.textContent = "الرمزان غير متطابقين."; return; }
      api("/api/setup", { passphrase: p1.value }).then(boot, function (err) { out.className = "error"; out.textContent = err.message; });
    } }, [
      el("label", { "for": "p1" }, ["الرمز الأساسي"]), p1,
      el("label", { "for": "p2" }, ["أعد كتابة الرمز"]), p2,
      el("button", { type: "submit", "class": "primary" }, ["حفظ الرمز"]),
    ]);
    app.replaceChildren(
      el("section", {}, [
        el("h1", {}, ["مولّد أكواد بلبل"]),
        el("p", {}, ["أول مرة تفتح الموقع. اختر الرمز الأساسي الذي تفتح به الموقع."]),
        el("div", { "class": "warn" }, ["لا يمكن استرجاع هذا الرمز إذا نسيته، ولن نقدر نفتح الموقع بدونه. احفظه في مكان آمن. " + rules()]),
        note ? errorLine(note) : el("span"),
        form, out,
      ]),
    );
  }
  function renderLogin(lockedUntil) {
    var p1 = el("input", { type: "password", id: "p1", autocomplete: "current-password" });
    var out = el("p", { role: "status" });
    var form = el("form", { onsubmit: function (e) {
      e.preventDefault();
      api("/api/login", { passphrase: p1.value }).then(boot, function (err) { out.className = "error"; out.textContent = err.message; });
    } }, [
      el("label", { "for": "p1" }, ["الرمز الأساسي"]), p1,
      el("button", { type: "submit", "class": "primary", disabled: lockedUntil ? "disabled" : null }, ["دخول"]),
    ]);
    var lockText = lockedUntil ? "محاولات كثيرة. حاول بعد " + Math.ceil((lockedUntil - Date.now()) / 60000) + " دقيقة." : "";
    app.replaceChildren(el("section", {}, [el("h1", {}, ["مولّد أكواد بلبل"]), lockText ? errorLine(lockText) : el("span"), form, out]));
  }
  function download(codes, pkg, games) {
    var gamesText = games === null ? "unlimited" : String(games);
    var csv = "code,package,games\\n" + codes.map(function (c) { return c + "," + pkg + "," + gamesText; }).join("\\n") + "\\n";
    var a = document.createElement("a");
    var url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.href = url;
    a.download = "bulbul-codes-" + pkg + "-" + new Date().toISOString().slice(0, 10) + ".csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  // Outside renderGenerator so the cards survive a refresh of the table.
  var sheet = el("section", { "class": "sheet" });
  sheet.hidden = true;
  var PACKS = [{ id: "games-3", games: 3, label: "3 ألعاب" }, { id: "games-10", games: 10, label: "10 ألعاب" }, { id: "unlimited", games: null, label: "لانهائي" }];
  function drawCard(canvas, code, label, square) {
    var W = 480, H = 600;
    canvas.width = W; canvas.height = H;
    var g = canvas.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
    g.fillStyle = "#000"; g.textAlign = "center"; g.direction = "rtl";
    g.font = "bold 34px system-ui, Tahoma, sans-serif";
    g.fillText("بلبل · " + label, W / 2, 50);
    if (square) {
      // Four empty modules around the code: scanners need the quiet zone.
      var unit = Math.floor(440 / (square.size + 8));
      var left = (W - unit * square.size) / 2, top = 80 + (440 - unit * square.size) / 2;
      for (var y = 0; y < square.size; y++) for (var x = 0; x < square.size; x++) {
        if (square.bits.charAt(y * square.size + x) === "1") g.fillRect(left + x * unit, top + y * unit, unit, unit);
      }
    }
    g.direction = "ltr";
    g.font = "bold 32px ui-monospace, Consolas, monospace";
    g.fillText(code, W / 2, 565);
  }
  function save(canvas, name) {
    canvas.toBlob(function (blob) {
      var a = document.createElement("a");
      var url = URL.createObjectURL(blob);
      a.href = url; a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    }, "image/png");
  }
  function showSheet(codes, pack) {
    var grid = el("div", { "class": "cards" });
    var canvases = codes.map(function (code) {
      var canvas = el("canvas", { role: "img", "aria-label": "QR " + code });
      drawCard(canvas, code, pack.label, null);
      grid.appendChild(el("div", { "class": "card" }, [canvas, el("button", { type: "button", onclick: function () { save(canvas, "bulbul-" + pack.id + "-" + code + ".png"); } }, ["حفظ الصورة"])]));
      return canvas;
    });
    sheet.replaceChildren(
      el("h2", {}, ["أكواد QR"]),
      el("p", {}, ["احفظ الصور أو اطبعها قبل ما تغلق الصفحة، فلن تظهر مرة ثانية. ملف CSV نزل معها."]),
      el("button", { type: "button", onclick: function () { window.print(); } }, ["طباعة"]),
      grid,
    );
    sheet.hidden = false;
    function step(start) {
      if (start >= codes.length) return Promise.resolve();
      var part = codes.slice(start, start + 5);
      return api("/api/qr", { codes: part }).then(function (d) {
        d.qr.forEach(function (square, i) { drawCard(canvases[start + i], part[i], pack.label, square); });
        return step(start + 5);
      });
    }
    return step(0);
  }
  function qrSection() {
    var pick = el("select", { id: "qrpack" }, PACKS.map(function (p, i) { return el("option", { value: String(i) }, [p.label]); }));
    var count = el("input", { id: "qrcount", type: "number", min: "1", max: "100", value: "1" });
    var status = el("p", { role: "status" });
    var button = el("button", { type: "button", "class": "primary" }, ["توليد أكواد QR"]);
    button.addEventListener("click", function () {
      var pack = PACKS[Number(pick.value)];
      var total = Number(count.value);
      if (!(total >= 1 && total <= 100 && Math.floor(total) === total)) { status.className = "error"; status.textContent = "اكتب عددًا من 1 إلى 100."; return; }
      button.disabled = true;
      status.className = ""; status.textContent = "جارٍ التوليد…";
      api("/api/generate", { package: pack.id, count: total, games: pack.games }).then(function (d) {
        download(d.codes, pack.id, pack.games);
        return showSheet(d.codes, pack).then(function () {
          status.textContent = "تم توليد " + d.codes.length + " كود.";
        }, function (err) {
          status.className = "error"; status.textContent = "الأكواد جاهزة لكن تعذّر رسم بعض المربعات: " + err.message;
        }).then(function () {
          return api("/api/summary").then(function (s) { renderGenerator(s.packages, status); }, function () {});
        });
      }).catch(function (err) { status.className = "error"; status.textContent = err.message; })
        .then(function () { button.disabled = false; });
    });
    return el("section", {}, [
      el("h2", {}, ["أكواد QR"]),
      el("label", { "for": "qrpack" }, ["الباقة"]), pick,
      el("label", { "for": "qrcount" }, ["عدد الأكواد (1 إلى 100)"]), count,
      button, status,
    ]);
  }
  function renderGenerator(summary, note) {
    var pkg = el("input", { id: "pkg", value: "full", maxlength: "40", dir: "ltr" });
    var count = el("input", { id: "count", type: "number", min: "1", max: "100000", value: "100" });
    var gamesInput = el("input", { id: "games", type: "number", min: "1", max: "100000", value: "10" });
    var unlimited = el("input", { id: "unlimited", type: "checkbox" });
    unlimited.addEventListener("change", function () { gamesInput.disabled = unlimited.checked; });
    var status = el("p", { role: "status" });
    var rows = summary.map(function (s) {
      var gamesLabel = s.games === null ? "لانهائي" : String(s.games);
      return el("tr", {}, [el("td", {}, [s.package]), el("td", {}, [gamesLabel]), el("td", {}, [String(s.total)]), el("td", {}, [String(s.redeemed)])]);
    });
    var button = el("button", { type: "button", "class": "primary" }, ["توليد وتنزيل CSV"]);
    button.addEventListener("click", function () {
      var name = pkg.value.trim().toLowerCase();
      var total = Math.floor(Number(count.value));
      var games = unlimited.checked ? null : Math.floor(Number(gamesInput.value));
      if (!/^[a-z0-9-]{1,40}$/.test(name)) { status.className = "error"; status.textContent = "اسم الباقة: حروف إنجليزية صغيرة وأرقام وشرطة فقط."; return; }
      if (!(total >= 1 && total <= 100000)) { status.className = "error"; status.textContent = "اكتب عددًا من 1 إلى 100000."; return; }
      if (games !== null && !(games >= 1 && games <= 100000)) { status.className = "error"; status.textContent = "عدد الألعاب من 1 إلى 100000، أو اختر لانهائي."; return; }
      button.disabled = true;
      var all = [], left = total, failure = "";
      function step() {
        if (left <= 0) return Promise.resolve();
        var batch = Math.min(left, 5000);
        return api("/api/generate", { package: name, count: batch, games: games }).then(function (d) {
          d.codes.forEach(function (c) { all.push(c); });
          left -= batch;
          status.className = "";
          status.textContent = "جارٍ التوليد… " + all.length;
          return step();
        });
      }
      step().catch(function (err) { failure = err.message; }).then(function () {
        // Whatever was made is downloaded, even after a failure, so no code is lost.
        if (all.length) download(all, name, games);
        status.className = failure ? "error" : "";
        status.textContent = failure ? "توقف التوليد بعد " + all.length + " كود: " + failure : "تم توليد " + all.length + " كود.";
        button.disabled = false;
        if (all.length) api("/api/summary").then(function (d) { renderGenerator(d.packages); }).catch(function () {});
      });
    });
    var logout = el("button", { type: "button", onclick: function () { sheet.replaceChildren(); sheet.hidden = true; api("/api/logout", {}).then(boot); } }, ["خروج"]);
    var qr = qrSection();
    if (note) qr.appendChild(note);
    app.replaceChildren(
      el("section", {}, [
        el("h1", {}, ["مولّد أكواد بلبل"]),
        el("p", {}, ["كل كود يُستعمل مرة واحدة ولا تاريخ انتهاء له. الملف الذي تنزله هو النسخة الوحيدة من الأكواد، لأن الموقع يحفظ بصمتها فقط."]),
        el("label", { "for": "pkg" }, ["اسم الباقة"]), pkg,
        el("label", { "for": "count" }, ["عدد الأكواد (1 إلى 100000)"]), count,
        el("label", { "for": "games" }, ["كم لعبة يعطي كل كود"]), gamesInput,
        el("label", {}, [unlimited, " لانهائي"]),
        button, status,
      ]),
      qr,
      sheet,
      el("section", {}, [
        el("h2", {}, ["ما تم توليده"]),
        el("table", {}, [el("thead", {}, [el("tr", {}, [el("th", {}, ["الباقة"]), el("th", {}, ["الألعاب"]), el("th", {}, ["المجموع"]), el("th", {}, ["المستعمل"])])]), el("tbody", {}, rows)]),
        logout,
      ]),
    );
  }
  function boot() {
    api("/api/state").then(function (s) {
      if (!s.setup) return renderSetup("");
      if (s.signedIn) return api("/api/summary").then(function (d) { renderGenerator(d.packages); });
      return renderLogin(s.lockedUntil);
    }).catch(function (err) { app.replaceChildren(errorLine(err.message)); });
  }
  boot();
})();
`;

/** Builds the page; `nonce` must match the Content-Security-Policy header. */
export function pageHtml(nonce: string): string {
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>مولّد أكواد بلبل</title>
<style>${STYLE}</style>
</head>
<body>
<main id="app"><p>جارٍ التحميل…</p></main>
<script nonce="${nonce}">${SCRIPT}</script>
</body>
</html>`;
}
