/* 나만의 리서치 노트 — 앱 동작
 * 잠금: 기기 코드(이 기기에서 만든 값) + 승인 코드(g1.…)로 내용 열쇠를 풀어 냄.
 * 데이터: data/*.enc.json 은 AES-256-GCM으로 암호화돼 있어, 열쇠 없이는 읽을 수 없음.
 */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const SALT = "research-note-g2";
  const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 헷갈리는 I, O, 0, 1 제외
  const EC = { name: "ECDH", namedCurve: "P-256" };
  let device = null; // { priv: 꺼낼 수 없는 비밀 키, pub, fp: 보이는 지문, code: PC로 보낼 d1.공개 키 }
  const BADGE = { ok: "확인", part: "일부", bad: "엇갈림", un: "미확인", blog: "블로그 기준", title: "제목 기준" };

  let contentKey = null;
  let reports = [];      // 목록 (최신 먼저)
  let current = 0;
  let currentReport = null;

  // ---------- 저장소 (실패해도 앱은 동작) ----------
  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* 저장 불가 */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* 저장 불가 */ } },
  };

  // ---------- 도우미 ----------
  const b64ToBytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const bytesToB64 = (u) => btoa(String.fromCharCode(...u));
  const bytesToB64url = (u) => bytesToB64(u).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const b64urlToStr = (s) => {
    s = s.replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    return dec.decode(b64ToBytes(s));
  };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : "");
  const todayStr = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const dotDate = (s) => (s || "").replace(/-/g, ".");

  // 본문 표시: HTML을 막은 뒤 {{용어|풀이}}와 [[딱지]]만 바꾼다
  function fmt(text) {
    let h = esc(text);
    h = h.replace(/\{\{([^|{}]+)\|([^{}]+)\}\}/g, (_, t, tip) =>
      `<button type="button" class="term" aria-expanded="false">${t}</button><span class="term-tip">${tip}</span>`);
    h = h.replace(/\[\[(ok|part|bad|un|blog|title)\]\]/g, (_, k) => `<span class="badge b-${k === "blog" || k === "title" ? "un" : k}">${BADGE[k]}</span>`);
    return h;
  }

  // ---------- 기기 키 (이 기기에서 만들고, 비밀 키는 꺼낼 수 없게 IndexedDB에 보관) ----------
  function idb() {
    return new Promise((res, rej) => {
      const r = indexedDB.open("rn-keys", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("k");
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  async function idbGet(key) {
    const db = await idb();
    return new Promise((res, rej) => { const q = db.transaction("k").objectStore("k").get(key); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  }
  async function idbPut(key, val) {
    const db = await idb();
    return new Promise((res, rej) => { const tx = db.transaction("k", "readwrite"); tx.objectStore("k").put(val, key); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); });
  }
  async function fingerprint(pub) {
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", pub));
    const s = Array.from(h.slice(0, 10), (b) => ALPHA[b % 32]).join("");
    return `${s.slice(0, 5)}-${s.slice(5)}`;
  }
  async function loadDevice() {
    let rec = null;
    try { rec = await idbGet("device"); } catch { /* IndexedDB 못 씀 */ }
    if (!rec) {
      // 예비: IndexedDB를 못 쓰는 브라우저면 localStorage에 둔 키를 쓴다(보호가 약함)
      const j = ls.get("rn.devkey");
      if (j) {
        try { const o = JSON.parse(j); rec = { priv: await crypto.subtle.importKey("jwk", o.priv, EC, false, ["deriveBits"]), pub: b64ToBytes(o.pub) }; } catch { rec = null; }
      }
    }
    if (!rec) {
      let saved = false;
      try {
        const pair = await crypto.subtle.generateKey(EC, false, ["deriveBits"]); // 비밀 키는 꺼낼 수 없음
        rec = { priv: pair.privateKey, pub: new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)) };
        await idbPut("device", rec);
        saved = true;
      } catch { /* 저장 실패 → 예비 방식 */ }
      if (!saved) {
        const pair = await crypto.subtle.generateKey(EC, true, ["deriveBits"]);
        const pub = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
        ls.set("rn.devkey", JSON.stringify({ priv: await crypto.subtle.exportKey("jwk", pair.privateKey), pub: bytesToB64(pub) }));
        rec = { priv: pair.privateKey, pub };
      }
    }
    device = { priv: rec.priv, pub: rec.pub, fp: await fingerprint(rec.pub), code: "d1." + bytesToB64url(rec.pub) };
  }

  // ---------- 암호 ----------
  async function unwrap(code) {
    const raw = code.trim().replace(/\s+/g, "");
    if (!raw.startsWith("g1.")) throw new Error("form");
    let p;
    try { p = JSON.parse(b64urlToStr(raw.slice(3))); } catch { throw new Error("form"); }
    if (!p || p.v !== 2 || !p.f || !p.e || !p.p || !p.w) throw new Error("form");
    if (p.f !== device.fp) { const e = new Error("device"); e.other = p.f; throw e; }
    let keyBytes;
    try {
      const eph = await crypto.subtle.importKey("raw", b64ToBytes(p.p), EC, false, []);
      const bits = await crypto.subtle.deriveBits({ name: "ECDH", public: eph }, device.priv, 256);
      const hk = await crypto.subtle.importKey("raw", bits, "HKDF", false, ["deriveKey"]);
      const wrapKey = await crypto.subtle.deriveKey(
        { name: "HKDF", hash: "SHA-256", salt: enc.encode(SALT), info: enc.encode(`rn-wrap|${p.f}|${p.e}`) },
        hk, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
      const w = b64ToBytes(p.w);
      keyBytes = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: w.slice(0, 12), additionalData: enc.encode(`g1|${p.f}|${p.e}`) }, wrapKey, w.slice(12));
    } catch { throw new Error("bad"); }
    const key = await crypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, ["decrypt"]);
    return { key, expires: p.e };
  }

  async function fetchSealed(path) {
    const res = await fetch(path, { cache: "no-cache" });
    if (!res.ok) throw new Error(`net:${res.status}`);
    const box = await res.json();
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: b64ToBytes(box.iv), additionalData: enc.encode("rn-data-v1") }, contentKey, b64ToBytes(box.ct));
    return JSON.parse(dec.decode(plain));
  }

  // ---------- 잠금 화면 ----------
  function showLock(msg, ok) {
    $("main").hidden = true;
    $("lock").hidden = false;
    $("lockMsg").textContent = msg || "";
    $("lockMsg").classList.toggle("ok", !!ok);
  }

  async function tryUnlock(code, silent) {
    try {
      const { key, expires } = await unwrap(code);
      if (todayStr() > expires) {
        showLock(`승인 기간이 ${dotDate(expires)}에 끝났어요. 새 승인 코드를 받아 넣어 주세요.`);
        return;
      }
      contentKey = key;
      ls.set("rn.code", code.trim());
      $("lock").hidden = true;
      $("main").hidden = false;
      await loadIndex();
    } catch (e) {
      if (silent) { showLock(""); return; }
      if (e.message === "device") showLock(`이 승인 코드는 다른 기기(${e.other})용이에요. 이 기기 코드로 다시 받아 주세요.`);
      else if (e.message === "form") showLock("g1.로 시작하는 승인 코드를 끝까지 붙여 넣어 주세요.");
      else showLock("승인 코드가 맞지 않아요. 코드를 다시 확인해 주세요.");
    }
  }

  // ---------- 목록과 리포트 ----------
  async function loadIndex() {
    $("loading").hidden = false;
    $("loadError").hidden = true;
    try {
      const idx = await fetchSealed("data/index.enc.json");
      reports = (idx.reports || []).slice().sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));
    } catch (e) {
      $("loading").hidden = true;
      if (String(e.message).startsWith("net")) {
        $("loadError").textContent = "목록을 불러오지 못했어요. 인터넷 연결을 확인해 주세요. (한 번 연 리포트는 오프라인에서도 열려요)";
        $("loadError").hidden = false;
      } else {
        ls.del("rn.code");
        contentKey = null;
        showLock("열쇠가 바뀌었어요. 새 승인 코드를 받아 넣어 주세요.");
      }
      return;
    }
    $("loading").hidden = true;
    const sel = $("reportSelect");
    sel.innerHTML = reports.map((r, i) => `<option value="${i}">${esc(dotDate(r.date))} · ${esc(r.topic)}</option>`).join("");
    if (!reports.length) {
      $("loadError").textContent = "아직 올라온 리포트가 없어요.";
      $("loadError").hidden = false;
      return;
    }
    const last = ls.get("rn.last");
    const i = reports.findIndex((r) => r.id === last);
    await openReport(i >= 0 ? i : 0);
  }

  async function openReport(i) {
    current = Math.max(0, Math.min(i, reports.length - 1));
    $("reportSelect").value = String(current);
    $("prevBtn").disabled = current >= reports.length - 1; // 이전 = 더 오래된 것
    $("nextBtn").disabled = current <= 0;
    $("loading").hidden = false;
    try {
      currentReport = await fetchSealed(`data/${reports[current].file}`);
    } catch {
      $("loading").hidden = true;
      $("loadError").textContent = "이 리포트를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.";
      $("loadError").hidden = false;
      return;
    }
    $("loading").hidden = true;
    $("loadError").hidden = true;
    ls.set("rn.last", reports[current].id);
    render(currentReport);
    window.scrollTo(0, 0);
  }

  function render(r) {
    $("rTopic").textContent = `${dotDate(r.date)} · ${r.topic || ""}`;
    $("rTitle").textContent = r.title || "";
    $("rSub").textContent = r.subtitle || "";
    $("rNotice").hidden = !r.notice;
    $("rNotice").innerHTML = r.notice ? fmt(r.notice) : "";

    // 탭 1: 핵심 브리핑
    let h = "";
    if (r.summary?.length) {
      h += `<h3 class="sec">📌 오늘의 핵심 3줄</h3>`;
      r.summary.forEach((s, n) => {
        h += `<div class="card sum"><span class="n">${n + 1}</span><div><b>${fmt(s.head)}</b>${fmt(s.body)}</div></div>`;
      });
    }
    (r.sections || []).forEach((s) => {
      h += `<h3 class="sec">${fmt(s.title)}</h3><div class="card">${(s.paras || []).map((p) => `<p>${fmt(p)}</p>`).join("")}`;
      if (s.opinion) h += `<div class="opinion">${fmt(s.opinion)}</div>`;
      h += `</div>`;
    });
    if (r.articles?.length) {
      h += `<h3 class="sec">🗂 기사 목록 (${r.articles.length}개)</h3>`;
      let lastField = null;
      r.articles.forEach((a) => {
        const url = safeUrl(a.link);
        const title = url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(a.title)}</a>` : `<b>${esc(a.title)}</b>`;
        const tag = a.field && a.field !== lastField ? `<span class="field-tag">${esc(a.field)}</span>` : "";
        lastField = a.field;
        h += `<div class="card art">${tag}${title}<span class="meta">${esc([a.source, a.time].filter(Boolean).join(" · "))}${a.badge ? " " + fmt(`[[${a.badge}]]`) : ""}</span>${a.point ? `<span class="pt">${fmt(a.point)}</span>` : ""}</div>`;
      });
    }
    $("tab-brief").innerHTML = h || `<p class="empty">내용이 없어요.</p>`;

    // 탭 2: 표 & 차트
    h = "";
    (r.tables || []).forEach((t, ti) => {
      const align = t.align || [];
      const head = t.columns.map((c, ci) => `<th class="${align[ci] === "r" ? "r" : ""}">${esc(c)}</th>`).join("");
      const body = t.rows.map((row) => `<tr>${row.map((c, ci) => `<td class="${align[ci] === "r" ? "r" : ""}">${fmt(c)}</td>`).join("")}</tr>`).join("");
      const cards = t.rows.map((row) => `<div class="row-card"><div class="rc-title">${fmt(row[0])}</div><dl>${row.slice(1).map((c, ci) => `<dt>${esc(t.columns[ci + 1])}</dt><dd>${fmt(c)}</dd>`).join("")}</dl></div>`).join("");
      h += `<div class="tblock" data-t="${ti}"><div class="tbl-head"><h3 class="sec">${fmt(t.title || "비교표")}</h3>
        <div class="view-toggle" role="group" aria-label="보기 방식"><button type="button" data-v="table">표</button><button type="button" data-v="cards">카드</button></div></div>
        <div class="tbl-wrap"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>
        <div class="row-cards">${cards}</div>${t.source ? `<p class="src">${fmt(t.source)}</p>` : ""}</div>`;
    });
    h += `<h3 class="sec">📈 차트</h3>`;
    if (r.charts?.length) {
      r.charts.forEach((c, ci) => {
        // 이미지 주소는 HTML에 끼워 넣지 않고, 아래에서 검사한 뒤 img.src에 직접 넣는다
        h += `<div class="card chart">${c.title ? `<b>${esc(c.title)}</b>` : ""}<img alt="${esc(c.title || "차트")}" data-chart="${ci}" data-zoom="1">${c.caption ? `<p class="src">${fmt(c.caption)}</p>` : ""}</div>`;
      });
    } else {
      h += `<p class="empty">이 리포트에는 차트가 없어요.</p>`;
    }
    $("tab-data").innerHTML = h;
    const IMG_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
    $("tab-data").querySelectorAll("img[data-chart]").forEach((img) => {
      const src = r.charts[Number(img.dataset.chart)]?.src || "";
      if (IMG_RE.test(src)) img.src = src; else img.replaceWith(Object.assign(document.createElement("p"), { className: "empty", textContent: "차트 이미지 형식이 올바르지 않아 표시하지 않았어요." }));
    });
    document.querySelectorAll(".tblock").forEach(updateToggle);

    // 탭 3: 체크 & 제안
    const state = loadChecks(r.id);
    h = "";
    if (r.checks?.length) {
      const done = r.checks.filter((c) => state[c.id]).length;
      h += `<h3 class="sec">⚠️ 추적해야 할 미확인 변수</h3><p class="progress" id="checkProg">${done} / ${r.checks.length} 확인함</p>`;
      r.checks.forEach((c) => {
        const on = !!state[c.id];
        h += `<label class="card check${on ? " done" : ""}"><input type="checkbox" data-check="${esc(c.id)}"${on ? " checked" : ""}><span class="ct"><b>${fmt(c.title)}</b>${c.why ? `<span>${fmt(c.why)}</span>` : ""}</span></label>`;
      });
    }
    if (r.suggestions?.length) {
      h += `<h3 class="sec">💡 지휘자 보완 및 확장 제안</h3>`;
      r.suggestions.forEach((s) => { h += `<div class="card sugg"><b>${fmt(s.title)}</b>${fmt(s.body)}</div>`; });
    }
    if (r.footer) h += `<p class="footer-note">${fmt(r.footer)}</p>`;
    $("tab-check").innerHTML = h || `<p class="empty">내용이 없어요.</p>`;
  }

  // 표/카드 토글: 기본은 화면 폭에 따라 자동, 누르면 그 방식으로 고정
  function updateToggle(block) {
    const v = block.dataset.view || (matchMedia("(max-width:480px)").matches ? "cards" : "table");
    block.querySelectorAll(".view-toggle button").forEach((b) => b.classList.toggle("on", b.dataset.v === v));
  }

  function loadChecks(id) {
    try { return JSON.parse(ls.get(`rn.check.${id}`) || "{}"); } catch { return {}; }
  }

  // ---------- 확대 모달 (두 손가락 확대·끌기, 두 번 눌러 원래대로) ----------
  const zoom = { pts: new Map(), s: 1, x: 0, y: 0, d0: 0, s0: 1, lastTap: 0 };
  function applyZoom() { $("modalImg").style.transform = `translate(${zoom.x}px,${zoom.y}px) scale(${zoom.s})`; }
  function resetZoom() { zoom.s = 1; zoom.x = 0; zoom.y = 0; applyZoom(); }
  function openModal(src, alt) { $("modalImg").src = src; $("modalImg").alt = alt || ""; resetZoom(); $("modal").hidden = false; }
  function closeModal() { $("modal").hidden = true; $("modalImg").src = ""; zoom.pts.clear(); }
  const dist = () => { const [a, b] = [...zoom.pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  const stage = $("modalStage");
  stage.addEventListener("pointerdown", (e) => {
    stage.setPointerCapture(e.pointerId);
    zoom.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (zoom.pts.size === 2) { zoom.d0 = dist(); zoom.s0 = zoom.s; }
  });
  stage.addEventListener("pointermove", (e) => {
    const p = zoom.pts.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (zoom.pts.size === 2 && zoom.d0) { zoom.s = Math.min(6, Math.max(1, zoom.s0 * dist() / zoom.d0)); applyZoom(); }
    else if (zoom.pts.size === 1 && zoom.s > 1) { zoom.x += dx; zoom.y += dy; applyZoom(); }
  });
  const endPtr = (e) => {
    const wasSingle = zoom.pts.size === 1;
    zoom.pts.delete(e.pointerId);
    if (zoom.pts.size < 2) zoom.d0 = 0;
    if (wasSingle && e.type === "pointerup") {
      const now = Date.now();
      if (now - zoom.lastTap < 300) { if (zoom.s > 1) resetZoom(); else { zoom.s = 2.5; applyZoom(); } zoom.lastTap = 0; }
      else zoom.lastTap = now;
    }
    if (zoom.s <= 1) { zoom.x = 0; zoom.y = 0; applyZoom(); }
  };
  stage.addEventListener("pointerup", endPtr);
  stage.addEventListener("pointercancel", endPtr);
  stage.addEventListener("wheel", (e) => { e.preventDefault(); zoom.s = Math.min(6, Math.max(1, zoom.s * (e.deltaY < 0 ? 1.15 : 0.87))); if (zoom.s === 1) { zoom.x = 0; zoom.y = 0; } applyZoom(); }, { passive: false });

  // ---------- 이벤트 ----------
  $("copyDevice").addEventListener("click", async () => {
    if (!device) return;
    try { await navigator.clipboard.writeText(device.code); showLock("기기 코드(d1.로 시작하는 긴 코드)를 복사했어요. PC에 보내 주세요.", true); }
    catch {
      const box = $("deviceFull");
      box.hidden = false;
      box.value = device.code;
      box.focus(); box.select();
      showLock("자동 복사가 안 돼요. 아래 칸의 코드를 길게 눌러 전부 복사해 주세요.");
    }
  });
  $("unlockBtn").addEventListener("click", () => tryUnlock($("codeInput").value, false));
  $("reportSelect").addEventListener("change", (e) => openReport(Number(e.target.value)));
  $("prevBtn").addEventListener("click", () => openReport(current + 1));
  $("nextBtn").addEventListener("click", () => openReport(current - 1));

  document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x === t));
    ["brief", "data", "check"].forEach((k) => { $(`tab-${k}`).hidden = k !== t.dataset.tab; });
    ls.set("rn.tab", t.dataset.tab);
    window.scrollTo(0, 0);
  }));

  document.addEventListener("click", (e) => {
    const term = e.target.closest(".term");
    if (term) { term.setAttribute("aria-expanded", term.getAttribute("aria-expanded") === "true" ? "false" : "true"); return; }
    const vb = e.target.closest(".view-toggle button");
    if (vb) { const blk = vb.closest(".tblock"); blk.dataset.view = vb.dataset.v; updateToggle(blk); return; }
    const img = e.target.closest("img[data-zoom]");
    if (img) openModal(img.src, img.alt);
  });
  document.addEventListener("change", (e) => {
    const cb = e.target.closest("input[data-check]");
    if (!cb || !currentReport) return;
    const st = loadChecks(currentReport.id);
    st[cb.dataset.check] = cb.checked;
    ls.set(`rn.check.${currentReport.id}`, JSON.stringify(st));
    cb.closest(".check").classList.toggle("done", cb.checked);
    const n = currentReport.checks.filter((c) => st[c.id]).length;
    const prog = $("checkProg");
    if (prog) prog.textContent = `${n} / ${currentReport.checks.length} 확인함`;
  });
  $("modalClose").addEventListener("click", closeModal);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("modal").hidden) closeModal(); });
  matchMedia("(max-width:480px)").addEventListener?.("change", () => document.querySelectorAll(".tblock").forEach(updateToggle));

  // ---------- 시작 ----------
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  const savedTab = ls.get("rn.tab");
  if (savedTab && savedTab !== "brief") document.querySelector(`.tab[data-tab="${savedTab}"]`)?.click();
  (async () => {
    if (!window.crypto?.subtle) { showLock("이 브라우저에서는 암호를 풀 수 없어요. https 주소로 열어 주세요."); return; }
    try { await loadDevice(); } catch { showLock("이 기기에서 기기 키를 만들 수 없어요. 사파리나 크롬 최신 버전으로 열어 주세요."); return; }
    $("deviceCode").textContent = device.fp;
    const saved = ls.get("rn.code");
    if (saved) tryUnlock(saved, true); else showLock("");
  })();
})();
