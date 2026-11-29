/* 나만의 리서치 노트 — 앱 동작
 * 잠금: 이 기기가 만든 비밀 키(꺼낼 수 없음) + 승인 코드(g1.…)로 내용 열쇠를 풀어 냄.
 * 데이터: data/*.enc.json 은 AES-256-GCM 암호문. 열쇠 없이는 읽을 수 없음.
 */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const SALT = "research-note-g2";
  const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 헷갈리는 I, O, 0, 1 제외
  const EC = { name: "ECDH", namedCurve: "P-256" };
  const BADGE = { ok: "확인", part: "일부", bad: "엇갈림", un: "미확인", blog: "블로그 기준", title: "제목 기준" };

  let device = null;     // { priv: 꺼낼 수 없는 비밀 키, pub, fp: 보이는 지문, code: PC로 보낼 d1.공개 키 }
  let contentKey = null;
  let allReports = [];   // 전체 목록 (최신 먼저)
  let reports = [];      // 태그로 거른 목록
  let current = 0;
  let currentReport = null;
  let activeTag = "";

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
  // 표시용 글에서 표시 기호를 걷어 낸 순수 문장
  const plain = (t) => String(t || "").replace(/\{\{([^|{}]+)\|[^{}]*\}\}/g, "$1").replace(/\[\[[a-z]+\]\]/g, "").replace(/\s+/g, " ").trim();
  const firstSentence = (t) => { const p = plain(t); const m = p.match(/^.+?(요\.|다\.|[.!?])(\s|$)/); return (m ? m[0] : p).trim().slice(0, 90); };

  // 본문 표시: HTML을 막은 뒤 {{용어|뜻|비유}}와 [[딱지]]만 바꾼다
  function fmt(text) {
    let h = esc(text);
    h = h.replace(/\{\{([^|{}]+)\|([^|{}]+)(?:\|([^{}]+))?\}\}/g, (_, t, m, a) =>
      `<button type="button" class="term" data-m="${m}" data-a="${a || ""}">${t}</button>`);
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

  // 오류 종류: net(연결·응답 실패) / format(파일 모양 이상) / key(열쇠가 맞지 않음 — 이때만 승인을 지운다)
  async function fetchSealed(path) {
    let res, box;
    try { res = await fetch(path, { cache: "no-cache" }); } catch { throw new Error("net:offline"); }
    if (!res.ok) throw new Error(`net:${res.status}`);
    try { box = await res.json(); } catch { throw new Error("format"); }
    if (!box || typeof box.iv !== "string" || typeof box.ct !== "string") throw new Error("format");
    let plainBytes;
    try {
      plainBytes = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: b64ToBytes(box.iv), additionalData: enc.encode("rn-data-v1") }, contentKey, b64ToBytes(box.ct));
    } catch { throw new Error("key"); }
    try { return JSON.parse(dec.decode(plainBytes)); } catch { throw new Error("format"); }
  }

  // ---------- 잠금 화면 ----------
  function showLock(msg, ok) {
    $("main").hidden = true;
    $("lock").hidden = false;
    $("lockMsg").textContent = msg || "";
    $("lockMsg").classList.toggle("ok", !!ok);
  }

  async function tryUnlock(code, silent) {
    // 1) 승인 코드 확인 — 여기서 난 오류만 '코드' 문제로 알린다
    let unlocked;
    try {
      unlocked = await unwrap(code);
    } catch (e) {
      if (silent) { showLock(""); return; }
      if (e.message === "device") showLock(`이 승인 코드는 다른 기기(${e.other})용이에요. 이 기기 코드로 다시 받아 주세요.`);
      else if (e.message === "form") showLock("g1.로 시작하는 승인 코드를 끝까지 붙여 넣어 주세요.");
      else showLock("승인 코드가 맞지 않아요. 코드를 다시 확인해 주세요.");
      return;
    }
    if (todayStr() > unlocked.expires) {
      showLock(`승인 기간이 ${dotDate(unlocked.expires)}에 끝났어요. 새 승인 코드를 받아 넣어 주세요.`);
      return;
    }
    contentKey = unlocked.key;
    ls.set("rn.code", code.trim());
    $("lock").hidden = true;
    $("main").hidden = false;
    // 2) 목록·화면 그리기 — 여기서 난 오류는 승인과 무관하므로 화면 안에 안내만 한다
    try {
      await loadIndex();
    } catch {
      $("loading").hidden = true;
      $("loadError").textContent = "화면을 그리다 문제가 생겼어요. 앱을 완전히 닫았다가 다시 열어 주세요. (승인은 그대로예요)";
      $("loadError").hidden = false;
    }
  }

  // ---------- 목록·태그 ----------
  async function loadIndex() {
    $("loading").hidden = false;
    $("loadError").hidden = true;
    try {
      const idx = await fetchSealed("data/index.enc.json");
      allReports = (idx.reports || []).slice().sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));
    } catch (e) {
      $("loading").hidden = true;
      if (e.message === "key") {
        ls.del("rn.code");
        contentKey = null;
        showLock("열쇠가 바뀌었어요. 새 승인 코드를 받아 넣어 주세요.");
      } else {
        $("loadError").textContent = e.message === "format"
          ? "목록 파일을 읽지 못했어요. 잠시 뒤 다시 열어 주세요."
          : "목록을 불러오지 못했어요. 인터넷 연결을 확인해 주세요. (한 번 연 리포트는 오프라인에서도 열려요)";
        $("loadError").hidden = false;
      }
      return;
    }
    $("loading").hidden = true;
    activeTag = ls.get("rn.tag") || "";
    renderTags();
    await applyFilter(ls.get("rn.last"));
  }

  function renderTags() {
    const count = new Map();
    allReports.forEach((r) => (r.tags || []).forEach((t) => count.set(t, (count.get(t) || 0) + 1)));
    const tags = [...count.keys()].sort((a, b) => count.get(b) - count.get(a) || a.localeCompare(b));
    if (activeTag && !count.has(activeTag)) activeTag = "";
    $("tagBar").hidden = tags.length === 0;
    $("tagBar").innerHTML = [`<button type="button" class="tag${activeTag ? "" : " on"}" data-tag="">전체 ${allReports.length}</button>`]
      .concat(tags.map((t) => `<button type="button" class="tag${t === activeTag ? " on" : ""}" data-tag="${esc(t)}">#${esc(t)} ${count.get(t)}</button>`)).join("");
  }

  async function applyFilter(preferId) {
    reports = activeTag ? allReports.filter((r) => (r.tags || []).includes(activeTag)) : allReports.slice();
    $("reportSelect").innerHTML = reports.map((r, i) => `<option value="${i}">${esc(dotDate(r.date))} · ${esc(r.topic)}</option>`).join("");
    if (!reports.length) {
      $("loadError").textContent = "아직 올라온 리포트가 없어요.";
      $("loadError").hidden = false;
      return;
    }
    const i = reports.findIndex((r) => r.id === preferId);
    await openReport(i >= 0 ? i : 0);
  }

  let openSeq = 0; // 빠르게 바꿀 때 늦게 도착한 이전 응답이 화면을 덮지 않도록
  async function openReport(i) {
    const my = ++openSeq;
    current = Math.max(0, Math.min(i, reports.length - 1));
    const target = reports[current];
    $("reportSelect").value = String(current);
    $("prevBtn").disabled = current >= reports.length - 1; // 이전 = 더 오래된 것
    $("nextBtn").disabled = current <= 0;
    $("loading").hidden = false;
    let rep;
    try {
      rep = await fetchSealed(`data/${target.file}`);
    } catch (e) {
      if (my !== openSeq) return;
      $("loading").hidden = true;
      $("loadError").textContent = e.message === "key"
        ? "이 리포트는 지금 열쇠로 열 수 없어요. 새 승인 코드가 필요할 수 있어요."
        : "이 리포트를 불러오지 못했어요. 인터넷 연결을 확인해 주세요.";
      $("loadError").hidden = false;
      return;
    }
    if (my !== openSeq) return;
    currentReport = rep;
    $("loading").hidden = true;
    $("loadError").hidden = true;
    ls.set("rn.last", target.id);
    try {
      render(currentReport);
    } catch {
      $("loadError").textContent = "이 리포트를 그리다 문제가 생겼어요. 앱을 닫았다가 다시 열어 주세요. (승인은 그대로예요)";
      $("loadError").hidden = false;
    }
    window.scrollTo(0, 0);
    updateProgress();
  }

  // ---------- 그리기 ----------
  const accordion = (id, title, sub, body, extra = "") =>
    `<section class="acc" id="${id}"><button type="button" class="acc-h" aria-expanded="false" aria-controls="${id}-b">
      <span class="acc-t">${title}${extra}</span>${sub ? `<span class="acc-c">${sub}</span>` : ""}<span class="chev" aria-hidden="true">▾</span>
    </button><div class="acc-b" id="${id}-b"><div class="acc-in"><div class="acc-body">${body}</div></div></div></section>`;

  function render(r) {
    $("rTopic").textContent = `${dotDate(r.date)} · ${r.topic || ""}`;
    $("rTitle").textContent = r.title || "";
    $("rSub").textContent = r.subtitle || "";

    // 탭 1: 핵심 브리핑
    let h = "";
    if (r.summary?.length) {
      h += `<div class="hero"><div class="hero-h">📌 오늘의 핵심 3줄</div><ol>${r.summary.map((s, n) =>
        `<li><span class="n">${n + 1}</span><div><b>${fmt(s.head)}</b>${fmt(s.body)}</div></li>`).join("")}</ol></div>`;
    }
    const chips = [];
    (r.sections || []).forEach((s, i) => (s.chips || []).forEach((c) => { if (!chips.some((x) => x.c === c)) chips.push({ c, i }); }));
    if (chips.length) h += `<div class="chips" aria-label="종목·섹터 바로 가기">${chips.map((x) => `<button type="button" class="chip" data-sec="${x.i}">${esc(x.c)}</button>`).join("")}</div>`;
    if (r.notice) h += `<p class="notice">${fmt(r.notice)}</p>`;
    if (r.sections?.length) {
      h += `<div class="sec-label">종목·섹터별 해설</div>`;
      r.sections.forEach((s, i) => {
        const body = (s.paras || []).map((p) => `<p>${fmt(p)}</p>`).join("") + (s.opinion ? `<div class="opinion">${fmt(s.opinion)}</div>` : "");
        // 헤더는 토글 버튼이라 안에 용어 버튼을 넣지 않는다(버튼 안 버튼 방지) → 표시 기호를 걷어 낸 글자만
        h += accordion(`sec-${i}`, esc(plain(s.title)), esc(plain(s.conclusion) || firstSentence((s.paras || [])[0])), body);
      });
    }
    if (r.articles?.length) {
      h += `<div class="sec-label">기사 목록 · ${r.articles.length}개</div>`;
      const groups = [];
      r.articles.forEach((a) => { let g = groups.find((x) => x.f === (a.field || "기타")); if (!g) groups.push(g = { f: a.field || "기타", list: [] }); g.list.push(a); });
      groups.forEach((g, gi) => {
        const body = g.list.map((a) => {
          const url = safeUrl(a.link);
          const title = url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(a.title)}</a>` : `<b>${esc(a.title)}</b>`;
          return `<div class="art">${title}<span class="meta">${esc([a.source, a.time].filter(Boolean).join(" · "))}${a.badge ? " " + fmt(`[[${a.badge}]]`) : ""}</span>${a.point ? `<span class="pt">${fmt(a.point)}</span>` : ""}</div>`;
        }).join("");
        h += accordion(`art-${gi}`, esc(g.f), esc(plain(g.list[0].title)), body, `<span class="count">${g.list.length}</span>`);
      });
    }
    $("tab-brief").innerHTML = h || `<p class="empty">내용이 없어요.</p>`;

    // 탭 2: 지표·표·차트
    h = "";
    if (r.stats?.length) {
      h += `<div class="sec-label">핵심 지표</div><div class="stats">${r.stats.slice(0, 4).map((s) =>
        `<div class="stat"><div class="sl">${esc(s.label)}</div><div class="sv">${esc(s.value)}</div>${s.sub ? `<div class="ss">${fmt(s.sub)}</div>` : ""}</div>`).join("")}</div>`;
    }
    const small = matchMedia("(max-width:480px)").matches;
    (r.tables || []).forEach((t, ti) => {
      const align = t.align || [];
      const head = t.columns.map((c, ci) => `<th class="${align[ci] === "r" ? "r" : ""}">${esc(c)}</th>`).join("");
      const body = t.rows.map((row) => `<tr>${row.map((c, ci) => `<td class="${align[ci] === "r" ? "r" : ""}">${fmt(c)}</td>`).join("")}</tr>`).join("");
      const cards = t.rows.map((row) => `<div class="row-card"><div class="rc-title">${fmt(row[0])}</div><dl>${row.slice(1).map((c, ci) => `<dt>${esc(t.columns[ci + 1])}</dt><dd>${fmt(c)}</dd>`).join("")}</dl></div>`).join("");
      const saved = ls.get(`rn.view.${r.id}.${ti}`);
      const view = saved || (small ? "cards" : "table");
      h += `<div class="tblock" data-t="${ti}" data-view="${view}"><div class="tbl-head"><span class="tbl-title">${fmt(t.title || "비교표")}</span>
        <div class="view-toggle" role="group" aria-label="보기 방식"><button type="button" data-v="cards">카드</button><button type="button" data-v="table">표</button></div></div>
        <div class="tbl-wrap"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>
        <div class="row-cards">${cards}</div>${t.source ? `<p class="src">${fmt(t.source)}</p>` : ""}</div>`;
    });
    h += `<div class="sec-label">차트</div>`;
    if (r.charts?.length) {
      r.charts.forEach((c, ci) => {
        // 이미지 주소는 HTML에 끼워 넣지 않고, 아래에서 검사한 뒤 img.src에 직접 넣는다
        h += `<div class="chart">${c.title ? `<b>${esc(c.title)}</b>` : ""}<img alt="${esc(c.title || "차트")}" data-chart="${ci}" data-zoom="1">${c.caption ? `<p class="src">${fmt(c.caption)}</p>` : ""}</div>`;
      });
    } else {
      h += `<p class="empty">이 리포트에는 차트가 없어요.</p>`;
    }
    $("tab-data").innerHTML = h;
    const IMG_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
    $("tab-data").querySelectorAll("img[data-chart]").forEach((img) => {
      const src = r.charts[Number(img.dataset.chart)]?.src || "";
      if (IMG_RE.test(src)) img.src = src;
      else img.replaceWith(Object.assign(document.createElement("p"), { className: "empty", textContent: "차트 이미지 형식이 올바르지 않아 표시하지 않았어요." }));
    });
    document.querySelectorAll(".tblock").forEach(updateToggle);

    // 탭 3: 체크·제안
    const state = loadChecks(r.id);
    h = "";
    if (r.checks?.length) {
      h += `<div class="sec-label">추적해야 할 미확인 변수</div><div class="prog-row"><div class="prog-track"><div class="prog-fill" id="checkFill"></div></div><span id="checkProg"></span></div><div class="list">`;
      r.checks.forEach((c) => {
        const on = !!state[c.id];
        h += `<label class="check${on ? " done" : ""}"><input type="checkbox" data-check="${esc(c.id)}"${on ? " checked" : ""}><span class="ct"><b>${fmt(c.title)}</b>${c.why ? `<span>${fmt(c.why)}</span>` : ""}</span></label>`;
      });
      h += `</div>`;
    }
    if (r.suggestions?.length) {
      h += `<div class="sec-label">지휘자 보완 및 확장 제안</div>`;
      r.suggestions.forEach((s) => { h += `<div class="insight"><div class="ik">${fmt(s.title)}</div><p>${fmt(s.body)}</p></div>`; });
    }
    if (r.footer) h += `<p class="footer-note">${fmt(r.footer)}</p>`;
    $("tab-check").innerHTML = h || `<p class="empty">내용이 없어요.</p>`;
    updateCheckProgress();
  }

  function updateToggle(block) {
    block.querySelectorAll(".view-toggle button").forEach((b) => b.classList.toggle("on", b.dataset.v === block.dataset.view));
  }
  function loadChecks(id) {
    try { return JSON.parse(ls.get(`rn.check.${id}`) || "{}"); } catch { return {}; }
  }
  function updateCheckProgress() {
    if (!currentReport?.checks?.length || !$("checkProg")) return;
    const st = loadChecks(currentReport.id);
    const n = currentReport.checks.filter((c) => st[c.id]).length;
    $("checkProg").textContent = `${n} / ${currentReport.checks.length} 확인함`;
    $("checkFill").style.width = `${(n / currentReport.checks.length) * 100}%`;
  }

  // ---------- 읽기 진행 바 ----------
  function updateProgress() {
    const max = document.documentElement.scrollHeight - innerHeight;
    $("progress").style.transform = `scaleX(${max > 0 ? Math.min(1, scrollY / max) : 0})`;
  }
  addEventListener("scroll", updateProgress, { passive: true });
  addEventListener("resize", updateProgress);

  // ---------- 용어 바텀 시트 ----------
  function openSheet(term, meaning, analogy) {
    $("sheetTitle").textContent = term;
    $("sheetMeaning").textContent = meaning;
    $("sheetAnalogy").hidden = !analogy;
    $("sheetAnalogy").textContent = analogy || "";
    $("sheetBack").hidden = false;
    $("sheet").hidden = false;
    $("sheetClose").focus();
  }
  function closeSheet() { $("sheet").hidden = true; $("sheetBack").hidden = true; }
  $("sheetBack").addEventListener("click", closeSheet);
  $("sheetClose").addEventListener("click", closeSheet);
  let sheetY = null;
  $("sheet").addEventListener("touchstart", (e) => { sheetY = e.touches[0].clientY; }, { passive: true });
  $("sheet").addEventListener("touchend", (e) => { if (sheetY !== null && e.changedTouches[0].clientY - sheetY > 60) closeSheet(); sheetY = null; });

  // ---------- 확대 모달 (두 손가락 확대·끌기, 두 번 눌러 원래대로) ----------
  const zoom = { pts: new Map(), s: 1, x: 0, y: 0, d0: 0, s0: 1, lastTap: 0 };
  function applyZoom() { $("modalImg").style.transform = `translate(${zoom.x}px,${zoom.y}px) scale(${zoom.s})`; }
  function resetZoom() { zoom.s = 1; zoom.x = 0; zoom.y = 0; applyZoom(); }
  function openModal(src, alt) { $("modalImg").src = src; $("modalImg").alt = alt || ""; resetZoom(); $("modal").hidden = false; }
  function closeModal() { $("modal").hidden = true; $("modalImg").removeAttribute("src"); zoom.pts.clear(); }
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
  $("tagBar").addEventListener("click", (e) => {
    const b = e.target.closest(".tag");
    if (!b) return;
    activeTag = b.dataset.tag;
    ls.set("rn.tag", activeTag);
    renderTags();
    applyFilter(reports[current]?.id);
  });

  function showTab(name) {
    document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x.dataset.tab === name));
    ["brief", "data", "check"].forEach((k) => { $(`tab-${k}`).hidden = k !== name; });
    ls.set("rn.tab", name);
    window.scrollTo(0, 0);
    updateProgress();
  }
  document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => showTab(t.dataset.tab)));

  function toggleAcc(btn, open) {
    const v = open ?? btn.getAttribute("aria-expanded") !== "true";
    btn.setAttribute("aria-expanded", v ? "true" : "false");
    setTimeout(updateProgress, 320);
  }

  document.addEventListener("click", (e) => {
    const term = e.target.closest(".term");
    if (term) { e.stopPropagation(); openSheet(term.textContent, term.dataset.m, term.dataset.a); return; }
    const acc = e.target.closest(".acc-h");
    if (acc) { toggleAcc(acc); return; }
    const chip = e.target.closest(".chip");
    if (chip) {
      const sec = $(`sec-${chip.dataset.sec}`);
      if (sec) {
        toggleAcc(sec.querySelector(".acc-h"), true);
        sec.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth", block: "start" });
        sec.classList.add("flash"); setTimeout(() => sec.classList.remove("flash"), 1200);
      }
      return;
    }
    const vb = e.target.closest(".view-toggle button");
    if (vb) {
      const blk = vb.closest(".tblock");
      blk.dataset.view = vb.dataset.v;
      ls.set(`rn.view.${currentReport.id}.${blk.dataset.t}`, vb.dataset.v);
      updateToggle(blk);
      return;
    }
    const img = e.target.closest("img[data-zoom]");
    if (img && img.src) openModal(img.src, img.alt);
  });
  document.addEventListener("change", (e) => {
    const cb = e.target.closest("input[data-check]");
    if (!cb || !currentReport) return;
    const st = loadChecks(currentReport.id);
    st[cb.dataset.check] = cb.checked;
    ls.set(`rn.check.${currentReport.id}`, JSON.stringify(st));
    cb.closest(".check").classList.toggle("done", cb.checked);
    updateCheckProgress();
  });
  $("modalClose").addEventListener("click", closeModal);
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!$("modal").hidden) closeModal();
    if (!$("sheet").hidden) closeSheet();
  });

  // ---------- 시작 ----------
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  const savedTab = ls.get("rn.tab");
  if (savedTab && savedTab !== "brief") showTab(savedTab);
  (async () => {
    if (!window.crypto?.subtle) { showLock("이 브라우저에서는 암호를 풀 수 없어요. https 주소로 열어 주세요."); return; }
    try { await loadDevice(); } catch { showLock("이 기기에서 기기 키를 만들 수 없어요. 사파리나 크롬 최신 버전으로 열어 주세요."); return; }
    $("deviceCode").textContent = device.fp;
    const saved = ls.get("rn.code");
    if (saved) tryUnlock(saved, true); else showLock("");
  })();
})();
