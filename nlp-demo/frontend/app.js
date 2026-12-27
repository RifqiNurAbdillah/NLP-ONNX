(() => {
  "use strict";

  const classes = ["Negatif", "Netral", "Positif"];
  const palette = ["#bf5147", "#d99a2b", "#2f8f83"];
  const tagClass = { Negatif: "red", Netral: "amber", Positif: "teal" };

  /* ---------- angka nyata dari notebook pelatihan ---------- */
  const counts = { Negatif: 3128, Netral: 3232, Positif: 3550 };       // 9.910 tweet bersih
  const support = { Negatif: 313, Netral: 323, Positif: 355 };          // data uji 991
  const report = {
    "IndoBERT p1": {
      Negatif: { pre: 0.8635, rec: 0.8690, f1: 0.8662 },
      Netral: { pre: 0.8070, rec: 0.7895, f1: 0.7981 },
      Positif: { pre: 0.8778, rec: 0.8901, f1: 0.8839 }
    },
    "NusaBERT": {
      Negatif: { pre: 0.7817, rec: 0.8466, f1: 0.8129 },
      Netral: { pre: 0.7669, rec: 0.7028, f1: 0.7334 },
      Positif: { pre: 0.8511, rec: 0.8535, f1: 0.8523 }
    }
  };
  const accuracy = { "IndoBERT p1": 0.8507, "NusaBERT": 0.8022 };
  const BEST = "IndoBERT p1";

  const fmtPct = (v) => (v * 100).toFixed(1).replace(".", ",");
  const fmt3 = (v) => v.toFixed(3).replace(".", ",");
  const nf = (n) => n.toLocaleString("id-ID");

  const mean = (obj, key) => classes.reduce((a, c) => a + obj[c][key], 0) / classes.length;
  const weighted = (obj, key) => classes.reduce((a, c) => a + support[c] * obj[c][key], 0) / 991;

  const perClass = classes.map((name) => ({
    name,
    pre: report[BEST][name].pre,
    rec: report[BEST][name].rec,
    f1: report[BEST][name].f1,
    sup: support[name]
  }));
  const macroF1 = mean(report[BEST], "f1");
  const macroPre = mean(report[BEST], "pre");
  const macroRec = mean(report[BEST], "rec");
  const acc = accuracy[BEST];
  const correct = Math.round(acc * 991);

  const set = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
  const setHTML = (id, html) => { const el = document.getElementById(id); if (el) el.innerHTML = html; };

  setHTML("kpi-acc", fmtPct(acc) + "<small>%</small>");
  set("kpi-f1", fmt3(macroF1));
  set("kpi-pre", fmt3(macroPre));
  set("kpi-rec", fmt3(macroRec));
  setHTML("p-acc", fmtPct(acc) + "<small>%</small>");
  set("p-f1", fmt3(macroF1));
  set("p-pre", fmt3(macroPre));
  set("p-rec", fmt3(macroRec));
  set("p-acc-sub", nf(correct) + " / 991 benar");

  /* ---------- tabel ringkasan & laporan ---------- */
  const statusOf = (f1) => f1 >= 0.85 ? '<span class="tag teal">Baik</span>' : f1 >= 0.80 ? '<span class="tag blue">Stabil</span>' : '<span class="tag amber">Perlu ditinjau</span>';
  document.querySelector("#summary-table tbody").innerHTML = perClass.map(c =>
    `<tr><td><span class="tag ${tagClass[c.name]}">${c.name}</span></td><td class="num">${fmt3(c.pre)}</td><td class="num">${fmt3(c.rec)}</td><td class="num">${fmt3(c.f1)}</td><td class="num">${nf(c.sup)}</td><td>${statusOf(c.f1)}</td></tr>`
  ).join("");

  document.querySelector("#report-table tbody").innerHTML = perClass.map(c =>
    `<tr><td>${c.name}</td><td class="num">${fmt3(c.pre)}</td><td class="num">${fmt3(c.rec)}</td><td class="num">${fmt3(c.f1)}</td><td class="num">${nf(c.sup)}</td></tr>`
  ).join("");
  document.querySelector("#report-table tfoot").innerHTML =
    `<tr><td>Macro avg</td><td class="num">${fmt3(macroPre)}</td><td class="num">${fmt3(macroRec)}</td><td class="num">${fmt3(mean(report[BEST], "f1"))}</td><td class="num">991</td></tr>
     <tr><td>Akurasi</td><td class="num">—</td><td class="num">—</td><td class="num">${fmt3(acc)}</td><td class="num">991</td></tr>`;

  /* ---------- F1 bars ---------- */
  document.getElementById("f1-bars").innerHTML = perClass.slice().sort((a, b) => b.f1 - a.f1).map(c =>
    `<div class="hrow"><span class="name">${c.name}</span><div class="htrack"><div class="hfill" style="width:${(c.f1 * 100).toFixed(1)}%;background:${palette[classes.indexOf(c.name)]}"></div></div><span class="hval">${fmt3(c.f1)}</span></div>`
  ).join("");

  /* ---------- perbandingan model ---------- */
  (() => {
    const rows = [];
    Object.keys(accuracy).forEach((m) => {
      rows.push({ label: `${m} · akurasi`, v: accuracy[m] });
      rows.push({ label: `${m} · F1`, v: mean(report[m], "f1") });
    });
    const max = Math.max(...rows.map(r => r.v));
    document.getElementById("mix-list").innerHTML = rows.map(r =>
      `<div class="hrow" style="grid-template-columns:minmax(0,1fr) 54px 40px">
         <span class="name" title="${r.label}">${r.label}</span>
         <div class="htrack"><div class="hfill" style="width:${(r.v / max) * 100}%;background:${r.label.startsWith("IndoBERT") ? "var(--blue)" : "var(--amber)"}"></div></div>
         <span class="hval">${fmt3(r.v)}</span></div>`
    ).join("");
  })();

  /* ---------- dukungan data uji ---------- */
  (() => {
    const max = Math.max(...Object.values(support));
    document.getElementById("mini-feats").innerHTML = Object.entries(support).map(([k, v]) =>
      `<div class="hrow" style="grid-template-columns:64px minmax(0,1fr) 30px"><span class="name" title="${k}">${k}</span><div class="htrack"><div class="hfill" style="width:${(v / max) * 100}%;background:${palette[classes.indexOf(k)]}"></div></div><span class="hval">${v}</span></div>`
    ).join("");
  })();

  /* ---------- distribusi ---------- */
  const maxCount = Math.max(...Object.values(counts));
  document.getElementById("dist-bars").innerHTML = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, v]) =>
    `<div class="hrow"><span class="name">${k}</span><div class="htrack"><div class="hfill" style="width:${(v / maxCount) * 100}%;background:${palette[classes.indexOf(k)]}"></div></div><span class="hval">${nf(v)}</span></div>`
  ).join("");

  /* ---------- F1 per kelas: grouped bar IndoBERT vs NusaBERT ---------- */
  (() => {
    const models = ["IndoBERT p1", "NusaBERT"];
    const colors = ["#3b6ea5", "#c9a227"];
    const w = 720, h = 230, pad = { t: 18, r: 10, b: 30, l: 34 };
    const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
    const maxV = 1;
    const groupW = iw / classes.length;
    const barW = Math.min(46, groupW * 0.26);
    const y = (v) => pad.t + ih - (v / maxV) * ih;
    const grid = [0, 0.25, 0.5, 0.75, 1].map(v =>
      `<line class="grid-line" x1="${pad.l}" x2="${w - pad.r}" y1="${y(v)}" y2="${y(v)}"></line><text class="axis-text" x="${pad.l - 6}" y="${y(v) + 3}" text-anchor="end">${v.toFixed(2).replace(".", ",")}</text>`
    ).join("");
    const groups = classes.map((c, i) => {
      const cx = pad.l + i * groupW + groupW / 2;
      const bars = models.map((m, j) => {
        const v = report[m][c].f1;
        const x = cx - barW - 2 + j * (barW + 4);
        const top = y(v);
        return `<rect x="${x}" y="${top}" width="${barW}" height="${pad.t + ih - top}" rx="2" fill="${colors[j]}"><title>${m} · ${c}: ${fmt3(v)}</title></rect>
          <text class="axis-text" x="${x + barW / 2}" y="${top - 4}" text-anchor="middle" style="font-size:8px">${fmt3(v)}</text>`;
      }).join("");
      return bars + `<text class="axis-text" x="${cx}" y="${h - 8}" text-anchor="middle" style="font-size:9px">${c}</text>`;
    }).join("");
    const legend = `<div class="legend" style="display:flex;gap:14px;margin-bottom:6px">${models.map((m, j) =>
      `<span style="display:flex;align-items:center;gap:5px;font-size:9px;color:var(--muted)"><span class="swatch" style="background:${colors[j]}"></span>${m}</span>`
    ).join("")}</div>`;
    document.getElementById("trend-chart").innerHTML = legend +
      `<svg class="chart-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="F1 per kelas untuk IndoBERT dan NusaBERT">
        ${grid}${groups}
      </svg>`;
  })();

  /* ---------- donut ---------- */
  (() => {
    const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    const tot = entries.reduce((a, [, v]) => a + v, 0);
    const r = 52, cx = 70, cy = 70, C = 2 * Math.PI * r;
    let off = 0;
    const segs = entries.map(([k, v]) => {
      const len = (v / tot) * C;
      const s = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${palette[classes.indexOf(k)]}" stroke-width="16"
        stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}"
        transform="rotate(-90 ${cx} ${cy})"><title>${k}: ${nf(v)}</title></circle>`;
      off += len;
      return s;
    }).join("");
    const legend = entries.map(([k, v]) =>
      `<div class="legend-row"><span class="swatch" style="background:${palette[classes.indexOf(k)]}"></span><span class="lname">${k}</span><span class="lval">${fmtPct(v / tot)}%</span></div>`
    ).join("");
    document.getElementById("donut-chart").innerHTML =
      `<div style="display:grid;grid-template-columns:140px minmax(0,1fr);gap:10px;align-items:center">
        <svg viewBox="0 0 140 140" width="140" height="140" role="img" aria-label="Komposisi sentimen">
          ${segs}
          <text x="${cx}" y="${cy - 2}" text-anchor="middle" font-size="18" font-weight="600" fill="#1f2430">${nf(tot)}</text>
          <text x="${cx}" y="${cy + 13}" text-anchor="middle" font-size="8" fill="#8b93a3" font-family="IBM Plex Mono, monospace" letter-spacing="1">TWEET</text>
        </svg>
        <div class="legend">${legend}</div>
      </div>`;
  })();

  /* ---------- tabel kontingensi McNemar ---------- */
  (() => {
    const el = document.getElementById("cm");
    const cells = [
      { v: 746, bg: "rgba(59,110,165,0.85)", fg: "#fff", t: "Keduanya benar" },
      { v: 97, bg: "rgba(191,81,71,0.35)", fg: "#1f2430", t: "Hanya IndoBERT benar" },
      { v: 49, bg: "rgba(217,154,43,0.35)", fg: "#1f2430", t: "Hanya NusaBERT benar" },
      { v: 99, bg: "rgba(105,113,130,0.22)", fg: "#1f2430", t: "Keduanya salah" }
    ];
    let h = `<div class="h"></div><div class="h">Nusa benar</div><div class="h">Nusa salah</div>`;
    h += `<div class="rh">Indo benar</div>`;
    [cells[0], cells[1]].forEach(c => { h += `<div class="cell" style="background:${c.bg};color:${c.fg}" title="${c.t}">${c.v}</div>`; });
    h += `<div class="rh">Indo salah</div>`;
    [cells[2], cells[3]].forEach(c => { h += `<div class="cell" style="background:${c.bg};color:${c.fg}" title="${c.t}">${c.v}</div>`; });
    el.innerHTML = h;
  })();

  /* ---------- navigasi ---------- */
  const titles = { ringkasan: "Ringkasan", prediksi: "Prediksi", dataset: "Analisis Dataset", performa: "Performa Model", wawasan: "Wawasan" };
  const nav = [...document.querySelectorAll(".side-nav button")];
  nav.forEach(btn => btn.addEventListener("click", () => {
    const page = btn.dataset.page;
    nav.forEach(b => b.removeAttribute("aria-current"));
    btn.setAttribute("aria-current", "page");
    document.querySelectorAll(".page").forEach(p => p.classList.toggle("is-active", p.id === "page-" + page));
    document.getElementById("crumb").textContent = titles[page];
    document.title = "Dasbor Sentimen Tweet · " + titles[page];
    window.scrollTo({ top: 0 });
  }));

  /* ---------- prediksi ---------- */
  const examples = {
    positif: 'Aelah pantes komen2 si pro pada "yaelah baru 100 hari, sabar" "dipikir presiden kayak ketua kelas" "mahasew4" 🙂',
    negatif: "@hexagrap_id Melalui Undang-undang ini, pemerintah berupaya mengurangi birokrasi yang memperlambat pertumbuhan ekonomi",
    netral: "Ketua KPK pilihan Mulyono pasti akan menyerang kebijakan Prabowo.\n\nPrabowo lemah."
  };

  const textEl = document.getElementById("news-text");
  const resultEl = document.getElementById("result");
  const historyBody = document.querySelector("#history-table tbody");
  const emptyMarkup = `<div class="empty"><strong>Belum ada teks</strong><span>Hasil kelas sentimen, sebaran skor per kelas, dan kata yang paling berpengaruh akan muncul di sini.</span></div>`;

  document.getElementById("examples").addEventListener("click", e => {
    const b = e.target.closest(".chip");
    if (b) { textEl.value = examples[b.dataset.ex]; textEl.focus(); }
  });

  document.getElementById("clear-btn").addEventListener("click", () => {
    textEl.value = "";
    resultEl.innerHTML = emptyMarkup;
    textEl.focus();
  });

  const API_BASE = /\/nlp(\/|$)/.test(location.pathname) ? "/nlp/api" : "/api"; // absolut: /nlp/ -> /nlp/api, root -> /api
  const classifyBtn = document.getElementById("classify-btn");
  const modelSel = document.getElementById("model-select");
  const LABELS = { negative: "Negatif", neutral: "Netral", positive: "Positif" };
  const niceLabel = (l) => LABELS[String(l).toLowerCase()] ||
    String(l).replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

  const renderPrediction = (data, text) => {
    const probs = [...data.probs].sort((a, b) => b.score - a.score);
    const top = { ...probs[0], label: niceLabel(probs[0].label) };
    const shownModel = data.model === "nusabert" ? "NusaBERT" : "IndoBERT";
    const resultModelEl = document.getElementById("result-model");
    if (resultModelEl) resultModelEl.textContent = shownModel;
    const modelAktif = data.mode === "onnx" || data.mode === "hf";
    const modeNote = modelAktif
      ? `Model ${shownModel} aktif`
      : "Mode demo: bobot model belum tersedia di server";
    resultEl.innerHTML = `
      <div class="result-head">
        <div><div class="result-label">Kelas teratas</div><div class="result-value">${top.label}</div></div>
        <div class="result-conf">Skor ${fmtPct(top.score)}%</div>
      </div>
      <div>
        ${probs.map(x => `<div class="prob-row ${x.label === probs[0].label ? "top" : ""}"><span class="pname">${niceLabel(x.label)}</span><div class="ptrack"><div class="pfill" style="width:${Math.max(1, x.score * 100)}%"></div></div><span class="pval">${fmtPct(x.score)}%</span></div>`).join("")}
      </div>
      ${data.keywords && data.keywords.length ? `<div class="terms">${data.keywords.slice(0, 8).map(t => `<span class="term pos">+ ${t}</span>`).join("")}</div>` : ""}
      <div class="terms" style="margin-top:10px">
        <span class="tag ${modelAktif ? "teal" : "amber"}">${modelAktif ? "Model aktif" : "Demo UI"}</span>
        <span class="tag blue">${data.latency_ms} ms</span>
      </div>
      <div class="hint" style="margin-top:8px">${modeNote}</div>`;

    const time = new Date().toTimeString().slice(0, 5);
    const short = text.length > 64 ? text.slice(0, 64) + "…" : text;
    if (historyBody.querySelector("td[colspan]")) historyBody.innerHTML = "";
    historyBody.insertAdjacentHTML("afterbegin",
      `<tr><td style="font-family:var(--mono);font-size:9.5px">${time}</td><td>${short.replace(/</g, "&lt;")}</td><td><span class="tag ${tagClass[top.label] || "blue"}">${top.label}</span></td><td class="num">${fmtPct(top.score)}%</td></tr>`);
  };

  classifyBtn.addEventListener("click", async () => {
    const text = textEl.value.trim();
    if (!text) {
      textEl.focus();
      resultEl.innerHTML = `<div class="empty"><strong>Teks masih kosong</strong><span>Tempel satu tweet atau komentar terlebih dahulu.</span></div>`;
      return;
    }
    classifyBtn.disabled = true;
    const original = classifyBtn.textContent;
    classifyBtn.textContent = "Memproses…";
    resultEl.innerHTML = `<div class="empty"><strong>Mengirim teks…</strong><span>Menunggu jawaban dari server model.</span></div>`;
    try {
      const res = await fetch(API_BASE + "/predict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, model: modelSel ? modelSel.value : undefined })
      });
      if (!res.ok) throw new Error("HTTP " + res.status);
      renderPrediction(await res.json(), text);
    } catch (err) {
      resultEl.innerHTML = `<div class="empty"><strong>Server tidak merespons</strong><span>Pastikan backend berjalan, lalu coba lagi. (${String(err.message).replace(/</g, "&lt;")})</span></div>`;
    } finally {
      classifyBtn.disabled = false;
      classifyBtn.textContent = original;
    }
  });

  // status server di sidebar
  (async () => {
    const el = document.getElementById("status-backend");
    if (!el) return;
    try {
      const r = await fetch(API_BASE + "/health");
      const d = await r.json();
      el.textContent = (d.mode === "onnx" || d.mode === "hf") ? "Model NLP aktif" : "Mode demo (model offline)";
    } catch (_) { el.textContent = "Server tidak terhubung"; }
  })();
})();
