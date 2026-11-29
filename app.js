/* 나만의 리서치 노트 v4 — AI 팀 결과물 보관함
 * 잠금: 이 기기가 만든 비밀 키(꺼낼 수 없음) + 승인 코드(g1.…)로 내용 열쇠를 풀어 냄.
 * 데이터: data/*.enc.json 은 AES-256-GCM 암호문. 열쇠 없이는 읽을 수 없음.
 * 화면: #/ 홈(분야별 방) · #/all 전체 · #/team 팀 · #/c/분야 · #/r/결과물id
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
  const CATS = [
    { key: "briefing", name: "모닝 브리핑", icon: "📰", bg: "#E8F3FF" },
    { key: "research", name: "기업·산업 리서치", icon: "🔬", bg: "#F0EBFF" },
    { key: "video", name: "영상", icon: "🎬", bg: "#FFEBEE" },
    { key: "image", name: "이미지", icon: "🖼️", bg: "#FFF4E0" },
    { key: "blog", name: "블로그", icon: "✍️", bg: "#E5F7EF" },
    { key: "proposal", name: "제안서·기획서", icon: "📑", bg: "#F2F4F6" },
  ];
  const CAT = Object.fromEntries(CATS.map((c) => [c.key, c]));
  const TEAM = {
    gemini: { name: "제미나이", role: "수집·자료 조사·이미지 판독", color: "var(--gem)", ch: "G" },
    codex: { name: "코덱스", role: "설계·분석·이미지 생성·검수", color: "var(--cdx)", ch: "C" },
    claude: { name: "클로드", role: "지휘·선정·집필·개발", color: "var(--cld)", ch: "C" },
  };

  let device = null;     // { priv, pub, fp, code }
  let contentKey = null;
  let index = [];        // 전체 목록 (최신 먼저)
  const cache = new Map(); // id → 풀어 둔 리포트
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
  const b64urlToStr = (s) => { s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; return dec.decode(b64ToBytes(s)); };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : "");
  const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const dotDate = (s) => (s || "").replace(/-/g, ".");
  const plain = (t) => String(t || "").replace(/\{\{([^|{}]+)\|[^{}]*\}\}/g, "$1").replace(/\[\[[a-z]+\]\]/g, "").replace(/\*\*/g, "").replace(/\s+/g, " ").trim();
  const firstSentence = (t) => { const p = plain(t); const m = p.match(/^.+?(요\.|다\.|[.!?])(\s|$)/); return (m ? m[0] : p).trim().slice(0, 90); };
  const catOf = (r) => CAT[r.category] || CAT.briefing;
  const IMG_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

  // 글 표시: 원문을 '용어'와 '나머지'로 먼저 나눈 뒤 각각 따로 이스케이프해서 HTML을 한 번만 만든다
  //  - 나머지 글: HTML을 막고 [[딱지]], **굵게**만 바꿈
  //  - 용어 {{용어|뜻|비유}}: 뜻·비유는 표시 기호를 걷어 낸 글자로만 속성에 넣음(속성이 깨지지 않게)
  const TERM_RE = /\{\{([^|{}]+)\|([^|{}]+)(?:\|([^{}]+))?\}\}/g;
  function inlineFmt(s) {
    return esc(s)
      .replace(/\[\[(ok|part|bad|un|blog|title)\]\]/g, (_, k) => `<span class="badge b-${k === "blog" || k === "title" ? "un" : k}">${BADGE[k]}</span>`)
      .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
  }
  function fmt(text) {
    const s = String(text ?? "");
    let out = "", last = 0, m;
    TERM_RE.lastIndex = 0;
    while ((m = TERM_RE.exec(s))) {
      out += inlineFmt(s.slice(last, m.index));
      out += `<button type="button" class="term" data-m="${esc(plain(m[2]))}" data-a="${esc(plain(m[3] || ""))}">${esc(plain(m[1]))}</button>`;
      last = TERM_RE.lastIndex;
    }
    return out + inlineFmt(s.slice(last));
  }
  const dots = (team) => `<span class="dots">${[...new Set((team || []).map((t) => t.who))].map((w) => `<span class="dot d-${esc(w)}" title="${esc(TEAM[w]?.name || w)}"></span>`).join("")}</span>`;

  // ---------- 기기 키 ----------
  function idb() {
    return new Promise((res, rej) => { const r = indexedDB.open("rn-keys", 1); r.onupgradeneeded = () => r.result.createObjectStore("k"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  }
  async function idbGet(key) { const db = await idb(); return new Promise((res, rej) => { const q = db.transaction("k").objectStore("k").get(key); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }
  async function idbPut(key, val) { const db = await idb(); return new Promise((res, rej) => { const tx = db.transaction("k", "readwrite"); tx.objectStore("k").put(val, key); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); }); }
  async function fingerprint(pub) {
    const h = new Uint8Array(await crypto.subtle.digest("SHA-256", pub));
    const s = Array.from(h.slice(0, 10), (b) => ALPHA[b % 32]).join("");
    return `${s.slice(0, 5)}-${s.slice(5)}`;
  }
  async function loadDevice() {
    let rec = null;
    try { rec = await idbGet("device"); } catch { /* IndexedDB 못 씀 */ }
    if (!rec) {
      const j = ls.get("rn.devkey"); // 예비: IndexedDB를 못 쓰는 브라우저
      if (j) { try { const o = JSON.parse(j); rec = { priv: await crypto.subtle.importKey("jwk", o.priv, EC, false, ["deriveBits"]), pub: b64ToBytes(o.pub) }; } catch { rec = null; } }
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
      const wrapKey = await crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: enc.encode(SALT), info: enc.encode(`rn-wrap|${p.f}|${p.e}`) }, hk, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
      const w = b64ToBytes(p.w);
      keyBytes = await crypto.subtle.decrypt({ name: "AES-GCM", iv: w.slice(0, 12), additionalData: enc.encode(`g1|${p.f}|${p.e}`) }, wrapKey, w.slice(12));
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
    try { plainBytes = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64ToBytes(box.iv), additionalData: enc.encode("rn-data-v1") }, contentKey, b64ToBytes(box.ct)); }
    catch { throw new Error("key"); }
    try { return JSON.parse(dec.decode(plainBytes)); } catch { throw new Error("format"); }
  }

  // ---------- 잠금 ----------
  function showLock(msg, ok) {
    $("main").hidden = true;
    $("lock").hidden = false;
    $("lockMsg").textContent = msg || "";
    $("lockMsg").classList.toggle("ok", !!ok);
  }
  async function tryUnlock(code, silent) {
    let unlocked;
    try { unlocked = await unwrap(code); }
    catch (e) {
      if (silent) { showLock(""); return; }
      if (e.message === "device") showLock(`이 승인 코드는 다른 기기(${e.other})용이에요. 이 기기 코드로 다시 받아 주세요.`);
      else if (e.message === "form") showLock("g1.로 시작하는 승인 코드를 끝까지 붙여 넣어 주세요.");
      else showLock("승인 코드가 맞지 않아요. 코드를 다시 확인해 주세요.");
      return;
    }
    if (todayStr() > unlocked.expires) { showLock(`승인 기간이 ${dotDate(unlocked.expires)}에 끝났어요. 새 승인 코드를 받아 넣어 주세요.`); return; }
    contentKey = unlocked.key;
    ls.set("rn.code", code.trim());
    $("lock").hidden = true;
    $("main").hidden = false;
    try { await loadIndex(); }
    catch { showError("화면을 그리다 문제가 생겼어요. 앱을 완전히 닫았다가 다시 열어 주세요. (승인은 그대로예요)"); }
  }
  function showError(msg) { $("loading").hidden = true; $("loadError").textContent = msg; $("loadError").hidden = false; }

  async function loadIndex() {
    $("loading").hidden = false;
    $("loadError").hidden = true;
    try {
      const idx = await fetchSealed("data/index.enc.json");
      index = (idx.reports || []).map((r) => ({ category: "briefing", kind: "briefing", ...r }))
        .sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));
    } catch (e) {
      if (e.message === "key") { ls.del("rn.code"); contentKey = null; showLock("열쇠가 바뀌었어요. 새 승인 코드를 받아 넣어 주세요."); }
      else showError(e.message === "format" ? "목록 파일을 읽지 못했어요. 잠시 뒤 다시 열어 주세요." : "목록을 불러오지 못했어요. 인터넷 연결을 확인해 주세요. (한 번 연 결과물은 오프라인에서도 열려요)");
      return;
    }
    $("loading").hidden = true;
    route();
  }

  // ---------- 길 찾기 ----------
  let routeSeq = 0;
  function setBar(title, back, onCard) {
    $("barTitle").textContent = title;
    $("backBtn").hidden = !back;
    document.querySelector(".appbar").classList.toggle("on-card", !!onCard);
  }
  function setTab(name) { document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.route === name)); }
  async function route() {
    if (!contentKey) return;
    const my = ++routeSeq;
    let h = "";
    try { h = decodeURIComponent(location.hash.replace(/^#\/?/, "")); } catch { h = ""; } // 깨진 주소는 홈으로
    $("loading").hidden = true; // 이전 화면에서 불러오던 표시가 남지 않게
    $("loadError").hidden = true;
    $("progress").style.transform = "scaleX(0)";
    window.scrollTo(0, 0);
    try {
      if (h.startsWith("r/")) { setTab(""); await viewReport(h.slice(2), my); }
      else if (h.startsWith("c/")) { setTab(""); viewCategory(h.slice(2)); }
      else if (h === "all") { setTab("all"); viewAll(); }
      else if (h === "team") { setTab("team"); viewTeam(); }
      else { setTab("home"); viewHome(); }
    } catch {
      if (my === routeSeq) showError("화면을 그리다 문제가 생겼어요. 앱을 닫았다가 다시 열어 주세요. (승인은 그대로예요)");
    }
  }
  addEventListener("hashchange", route);
  $("backBtn").addEventListener("click", () => {
    if (history.length > 1 && sessionStorage.getItem("rn.nav")) history.back();
    else location.hash = "#/";
  });
  addEventListener("hashchange", () => { try { sessionStorage.setItem("rn.nav", "1"); } catch { /* 무시 */ } });

  // ---------- 목록 행 ----------
  const rowHtml = (r) => {
    const c = catOf(r);
    return `<a class="row" href="#/r/${encodeURIComponent(r.id)}"><span class="ic" style="background:${c.bg}">${c.icon}</span>
      <span class="tx"><span class="tt">${esc(r.title)}</span><span class="mt">${esc(dotDate(r.date))} · ${esc(r.topic || c.name)} ${dots(r.team)}</span></span><span class="ch">›</span></a>`;
  };
  const listHtml = (items) => items.length ? `<div class="list-card">${items.map(rowHtml).join("")}</div>` : `<p class="empty card">아직 결과물이 없어요.</p>`;

  // ---------- 홈 ----------
  function viewHome() {
    setBar("리서치 노트", false, false);
    const latest = index[0];
    const count = (k) => index.filter((r) => r.category === k).length;
    let h = `<div class="big-title">우리 팀 결과물</div>`;
    if (latest) {
      const c = catOf(latest);
      h += `<a class="hero-card" href="#/r/${encodeURIComponent(latest.id)}"><div class="k">${c.icon} 최신 · ${esc(c.name)}</div><div class="t">${esc(latest.title)}</div>
        <div class="m">${esc(dotDate(latest.date))} · ${esc(latest.topic || "")}</div><span class="go">열어 보기 ›</span></a>`;
    }
    h += `<div class="sec-h"><h3>분야</h3></div><div class="cat-grid">${CATS.map((c) => {
      const n = count(c.key);
      return `<a class="cat-tile${n ? "" : " zero"}" href="#/c/${c.key}"><span class="ic" style="background:${c.bg}">${c.icon}</span><span class="nm">${esc(c.name)}</span><span class="ct">${n}개</span></a>`;
    }).join("")}</div>`;
    h += `<div class="sec-h"><h3>최근 결과물</h3><a href="#/all">모두 보기</a></div>${listHtml(index.slice(0, 5))}`;
    $("view").innerHTML = h;
  }

  // ---------- 전체 (태그·분야 칩) ----------
  function viewAll() {
    setBar("전체", false, false);
    const tags = new Map();
    index.forEach((r) => (r.tags || []).forEach((t) => tags.set(t, (tags.get(t) || 0) + 1)));
    let filter = ls.get("rn.filter") || "";
    if (filter && !CAT[filter.slice(2)] && !tags.has(filter.slice(2))) filter = "";
    const chips = [`<button class="chip${filter ? "" : " on"}" data-filter="">전체 ${index.length}</button>`]
      .concat(CATS.filter((c) => index.some((r) => r.category === c.key)).map((c) => `<button class="chip${filter === "c:" + c.key ? " on" : ""}" data-filter="c:${c.key}">${c.icon} ${esc(c.name)}</button>`))
      .concat([...tags.keys()].sort((a, b) => tags.get(b) - tags.get(a)).map((t) => `<button class="chip${filter === "t:" + t ? " on" : ""}" data-filter="t:${esc(t)}">#${esc(t)}</button>`));
    const items = index.filter((r) => !filter || (filter.startsWith("c:") ? r.category === filter.slice(2) : (r.tags || []).includes(filter.slice(2))));
    $("view").innerHTML = `<div class="big-title">모든 결과물</div><div class="chips" id="filterChips">${chips.join("")}</div>${listHtml(items)}`;
  }

  // ---------- 팀 ----------
  function viewTeam() {
    setBar("팀", false, false);
    let h = `<div class="big-title">우리 AI 팀</div><p class="muted small" style="margin:0 4px">PC의 클로드가 지휘하고, 제미나이와 코덱스가 일을 나눠 맡아요.</p>`;
    Object.entries(TEAM).forEach(([k, m]) => {
      const jobs = [];
      index.forEach((r) => (r.team || []).filter((t) => t.who === k).forEach((t) => jobs.push({ r, t })));
      h += `<div class="card member"><div class="member-h"><span class="avatar" style="background:${m.color}">${m.name[0]}</span>
        <div><div class="nm">${m.name}</div><div class="rl">${m.role}</div></div><div class="cnt"><b>${jobs.length}</b><span>참여</span></div></div>
        ${jobs.slice(0, 4).map(({ r, t }) => `<a class="task" href="#/r/${encodeURIComponent(r.id)}"><b>${esc(t.role)}</b><span>${esc(dotDate(r.date))} · ${esc(r.title)}</span></a>`).join("")}
        ${jobs.length ? "" : `<p class="muted small" style="margin:0">아직 기록된 작업이 없어요.</p>`}</div>`;
    });
    $("view").innerHTML = h;
  }

  // ---------- 분야 방 ----------
  function viewCategory(key) {
    const c = CAT[key] || CAT.briefing;
    setBar(c.name, true, false);
    const items = index.filter((r) => r.category === c.key);
    const hint = { blog: "블로그 글을 만들면 여기에 쌓여요.", proposal: "제안서·기획서를 만들면 여기에 쌓여요." }[c.key] || "결과물을 만들면 여기에 쌓여요.";
    $("view").innerHTML = `<div class="big-title">${c.icon} ${esc(c.name)}</div><p class="muted small" style="margin:0 4px">${items.length}개 · PC 채팅에서 "앱으로 올려 줘"라고 하면 추가돼요</p>
      ${items.length ? listHtml(items) : `<p class="empty card">${hint}</p>`}`;
  }

  // ---------- 결과물 화면 ----------
  async function viewReport(id, my) {
    const meta = index.find((r) => r.id === id);
    if (!meta) { setBar("결과물", true, true); $("view").innerHTML = `<p class="empty card">이 결과물을 찾을 수 없어요.</p>`; return; }
    const c = catOf(meta);
    setBar(c.name, true, true);
    let r = cache.get(id);
    if (!r) {
      $("loading").hidden = false;
      try { r = await fetchSealed(`data/${meta.file}`); }
      catch (e) {
        if (my !== routeSeq) return;
        showError(e.message === "key" ? "이 결과물은 지금 열쇠로 열 수 없어요. 새 승인 코드가 필요할 수 있어요." : "이 결과물을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.");
        return;
      }
      cache.set(id, r);
    }
    if (my !== routeSeq) return;
    $("loading").hidden = true;
    r = { category: meta.category, kind: meta.kind || "briefing", ...r };
    currentReport = r;
    ls.set("rn.last", id);
    let h = `<div class="r-head"><span class="pill-cat" style="background:${c.bg}">${c.icon} ${esc(c.name)}</span><h1>${esc(r.title)}</h1>
      <div class="meta">${esc(dotDate(r.date))}${r.topic ? " · " + esc(r.topic) : ""}</div>${r.subtitle ? `<div class="meta">${esc(r.subtitle)}</div>` : ""}</div>`;
    if (r.team?.length) {
      h += `<div class="card teamlog"><div class="tl-h">팀 작업 기록</div>${r.team.map((t) => {
        const m = TEAM[t.who] || { name: t.who, color: "var(--muted)" };
        return `<div class="tl"><span class="who"><span class="dot d-${esc(t.who)}"></span>${esc(m.name)}</span><span class="role">${esc(t.role)}</span>${t.detail ? `<span class="det">${esc(t.detail)}</span>` : ""}</div>`;
      }).join("")}</div>`;
    }
    const kind = r.kind;
    const segs = kind === "briefing" ? [["brief", "핵심 브리핑"], ["data", "표·차트"], ["check", "체크·제안"]]
      : kind === "video" ? [["script", "대본·큐시트"], ...(r.subtitles?.length ? [["subs", "자막"]] : []), ...(r.images?.length ? [["thumbs", "썸네일"]] : [])]
      : [];
    if (segs.length > 1) h += `<div class="seg" role="tablist">${segs.map(([k, n], i) => `<button type="button" data-seg="${k}" class="${i ? "" : "on"}">${n}</button>`).join("")}</div>`;
    if (kind === "briefing") h += panelBrief(r) + panelData(r) + panelCheck(r);
    else if (kind === "video") {
      h += `<div class="panel" data-panel="script">${docHtml(r)}</div>`;
      if (r.subtitles?.length) h += `<div class="panel" data-panel="subs" hidden><div class="card cues">${r.subtitles.map((s) => `<div class="cue"><span class="tm">${esc(s.t)}</span><span>${esc(s.text)}</span></div>`).join("")}</div></div>`;
      if (r.images?.length) h += `<div class="panel" data-panel="thumbs" hidden>${galleryHtml(r.images)}</div>`;
    } else if (kind === "gallery") {
      h += galleryHtml(r.images || []) + (r.blocks?.length ? docHtml(r) : "");
    } else {
      h += docHtml(r);
    }
    if (r.footer && kind !== "briefing") h += `<p class="footer-note">${fmt(r.footer)}</p>`;
    $("view").innerHTML = h;
    // 그림은 HTML에 끼워 넣지 않고 검사한 뒤 img.src에 직접 넣는다
    $("view").querySelectorAll("img[data-img]").forEach((img) => {
      const [kindKey, n] = img.dataset.img.split(":");
      const src = (kindKey === "chart" ? r.charts : r.images)?.[Number(n)]?.src || "";
      if (IMG_RE.test(src)) img.src = src;
      else img.replaceWith(Object.assign(document.createElement("p"), { className: "empty", textContent: "그림 형식이 올바르지 않아 표시하지 않았어요." }));
    });
    updateCheckProgress();
    updateProgress();
  }

  const accordion = (id, title, sub, body, extra = "") =>
    `<section class="acc" id="${id}"><button type="button" class="acc-h" aria-expanded="false" aria-controls="${id}-b">
      <span class="acc-t">${title}${extra}</span>${sub ? `<span class="acc-c">${sub}</span>` : ""}<span class="chev" aria-hidden="true">▼</span>
    </button><div class="acc-b" id="${id}-b"><div class="acc-in"><div class="acc-body">${body}</div></div></div></section>`;

  function tableHtml(t, key) {
    const align = t.align || [];
    const head = t.columns.map((c, ci) => `<th class="${align[ci] === "r" ? "r" : ""}">${esc(c)}</th>`).join("");
    const body = t.rows.map((row) => `<tr>${row.map((c, ci) => `<td class="${align[ci] === "r" ? "r" : ""}">${fmt(c)}</td>`).join("")}</tr>`).join("");
    const cards = t.rows.map((row) => `<div class="row-card"><div class="rc-title">${fmt(row[0])}</div><dl>${row.slice(1).map((c, ci) => `<dt>${esc(t.columns[ci + 1])}</dt><dd>${fmt(c)}</dd>`).join("")}</dl></div>`).join("");
    const small = matchMedia("(max-width:480px)").matches;
    const view = ls.get(`rn.view.${key}`) || (small && t.columns.length > 2 ? "cards" : "table");
    return `<div class="tblock" data-key="${esc(key)}" data-view="${view}"><div class="tbl-head"><span class="tbl-title">${fmt(t.title || "")}</span>
      <div class="view-toggle" role="group" aria-label="보기 방식"><button type="button" data-v="cards" class="${view === "cards" ? "on" : ""}">카드</button><button type="button" data-v="table" class="${view === "table" ? "on" : ""}">표</button></div></div>
      <div class="tbl-wrap"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div><div class="row-cards">${cards}</div>${t.source ? `<p class="src">${fmt(t.source)}</p>` : ""}</div>`;
  }
  const galleryHtml = (imgs) => `<div class="gallery${imgs.length === 1 ? " one" : ""}">${imgs.map((g, i) =>
    `<div class="shot"><img alt="${esc(g.title || "그림")}" data-img="img:${i}" data-zoom="1">${g.title ? `<div class="cap">${esc(g.title)}</div>` : ""}</div>`).join("")}</div>`;

  function docHtml(r) {
    const blocks = r.blocks || [];
    const heads = blocks.map((b, i) => (b.t === "h2" ? { i, text: plain(b.text) } : null)).filter(Boolean);
    let h = "";
    if (r.highlights?.length) h += `<div class="card hero3"><div class="h">📌 핵심</div><ol>${r.highlights.map((x, n) => `<li><span class="n">${n + 1}</span><div>${fmt(x)}</div></li>`).join("")}</ol></div>`;
    if (heads.length > 2) h += `<div class="toc">${heads.map((x) => `<button type="button" data-goto="h-${x.i}">${esc(x.text)}</button>`).join("")}</div>`;
    let tn = 0;
    h += `<article class="doc">${blocks.map((b, i) => {
      switch (b.t) {
        case "h2": return `<h2 id="h-${i}">${fmt(b.text)}</h2>`;
        case "h3": return `<h3>${fmt(b.text)}</h3>`;
        case "p": return `<p>${fmt(b.text)}</p>`;
        case "ul": return `<ul>${b.items.map((x) => `<li>${fmt(x)}</li>`).join("")}</ul>`;
        case "ol": return `<ol>${b.items.map((x) => `<li>${fmt(x)}</li>`).join("")}</ol>`;
        case "quote": return `<blockquote>${b.lines.map((x) => `<p>${fmt(x)}</p>`).join("")}</blockquote>`;
        case "table": return tableHtml(b, `${r.id}.d${tn++}`);
        case "hr": return "<hr>";
        case "pre": return `<pre>${esc(b.text)}</pre>`;
        default: return "";
      }
    }).join("")}</article>`;
    return h;
  }

  // 모닝 브리핑 3면
  function panelBrief(r) {
    let h = `<div class="panel" data-panel="brief">`;
    if (r.summary?.length) h += `<div class="card hero3"><div class="h">📌 오늘의 핵심 3줄</div><ol>${r.summary.map((s, n) => `<li><span class="n">${n + 1}</span><div><b>${fmt(s.head)}</b>${fmt(s.body)}</div></li>`).join("")}</ol></div>`;
    const chips = [];
    (r.sections || []).forEach((s, i) => (s.chips || []).forEach((c) => { if (!chips.some((x) => x.c === c)) chips.push({ c, i }); }));
    if (chips.length) h += `<div class="jump">${chips.map((x) => `<button type="button" data-sec="${x.i}">${esc(x.c)}</button>`).join("")}</div>`;
    if (r.notice) h += `<p class="notice">${fmt(r.notice)}</p>`;
    (r.sections || []).forEach((s, i) => {
      const body = (s.paras || []).map((p) => `<p>${fmt(p)}</p>`).join("") + (s.opinion ? `<div class="opinion">${fmt(s.opinion)}</div>` : "");
      // 헤더는 토글 버튼이라 안에 용어 버튼을 넣지 않는다(버튼 안 버튼 방지)
      h += accordion(`sec-${i}`, esc(plain(s.title)), esc(plain(s.conclusion) || firstSentence((s.paras || [])[0])), body);
    });
    if (r.articles?.length) {
      const groups = [];
      r.articles.forEach((a) => { let g = groups.find((x) => x.f === (a.field || "기타")); if (!g) groups.push(g = { f: a.field || "기타", list: [] }); g.list.push(a); });
      h += `<div class="sec-h"><h3>기사 목록</h3><span class="muted small">${r.articles.length}개</span></div>`;
      groups.forEach((g, gi) => {
        const body = g.list.map((a) => {
          const url = safeUrl(a.link);
          const title = url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(a.title)}</a>` : `<b>${esc(a.title)}</b>`;
          return `<div class="art">${title}<span class="meta">${esc([a.source, a.time].filter(Boolean).join(" · "))}${a.badge ? " " + fmt(`[[${a.badge}]]`) : ""}</span>${a.point ? `<span class="pt">${fmt(a.point)}</span>` : ""}</div>`;
        }).join("");
        h += accordion(`art-${gi}`, esc(g.f), esc(plain(g.list[0].title)), body, `<span class="count">${g.list.length}</span>`);
      });
    }
    return h + `</div>`;
  }
  function panelData(r) {
    let h = `<div class="panel" data-panel="data" hidden>`;
    if (r.stats?.length) h += `<div class="stats">${r.stats.slice(0, 4).map((s) => `<div class="stat"><div class="sl">${esc(s.label)}</div><div class="sv">${esc(s.value)}</div>${s.sub ? `<div class="ss">${fmt(s.sub)}</div>` : ""}</div>`).join("")}</div>`;
    (r.tables || []).forEach((t, ti) => { h += `<div class="card">${tableHtml(t, `${r.id}.${ti}`)}</div>`; });
    if (r.charts?.length) r.charts.forEach((c, ci) => { h += `<div class="shot"><img alt="${esc(c.title || "차트")}" data-img="chart:${ci}" data-zoom="1">${c.title || c.caption ? `<div class="cap">${esc(c.title || "")} ${c.caption ? fmt(c.caption) : ""}</div>` : ""}</div>`; });
    else h += `<p class="empty">이 리포트에는 차트가 없어요.</p>`;
    return h + `</div>`;
  }
  function panelCheck(r) {
    const st = loadChecks(r.id);
    let h = `<div class="panel" data-panel="check" hidden>`;
    if (r.checks?.length) {
      h += `<div class="sec-h"><h3>추적해야 할 미확인 변수</h3></div><div class="prog-row"><div class="prog-track"><div class="prog-fill" id="checkFill"></div></div><span id="checkProg"></span></div><div class="list">`;
      r.checks.forEach((c) => { const on = !!st[c.id]; h += `<label class="check${on ? " done" : ""}"><input type="checkbox" data-check="${esc(c.id)}"${on ? " checked" : ""}><span class="ct"><b>${fmt(c.title)}</b>${c.why ? `<span>${fmt(c.why)}</span>` : ""}</span></label>`; });
      h += `</div>`;
    }
    if (r.suggestions?.length) { h += `<div class="sec-h"><h3>지휘자 보완 및 확장 제안</h3></div>`; r.suggestions.forEach((s) => { h += `<div class="card insight"><div class="ik">${fmt(s.title)}</div><p>${fmt(s.body)}</p></div>`; }); }
    if (r.footer) h += `<p class="footer-note">${fmt(r.footer)}</p>`;
    return h + `</div>`;
  }
  function loadChecks(id) { try { return JSON.parse(ls.get(`rn.check.${id}`) || "{}"); } catch { return {}; } }
  function updateCheckProgress() {
    if (!currentReport?.checks?.length || !$("checkProg")) return;
    const st = loadChecks(currentReport.id);
    const n = currentReport.checks.filter((c) => st[c.id]).length;
    $("checkProg").textContent = `${n} / ${currentReport.checks.length} 확인함`;
    $("checkFill").style.width = `${(n / currentReport.checks.length) * 100}%`;
  }

  // ---------- 읽기 진행 바 ----------
  function updateProgress() {
    const onReport = location.hash.startsWith("#/r/");
    const max = document.documentElement.scrollHeight - innerHeight;
    $("progress").style.transform = `scaleX(${onReport && max > 0 ? Math.min(1, scrollY / max) : 0})`;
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

  // ---------- 그림 확대 (두 손가락 확대·끌기, 두 번 눌러 원래대로) ----------
  const zoom = { pts: new Map(), s: 1, x: 0, y: 0, d0: 0, s0: 1, lastTap: 0 };
  function applyZoom() { $("modalImg").style.transform = `translate(${zoom.x}px,${zoom.y}px) scale(${zoom.s})`; }
  function resetZoom() { zoom.s = 1; zoom.x = 0; zoom.y = 0; applyZoom(); }
  function openModal(src, alt) { $("modalImg").src = src; $("modalImg").alt = alt || ""; resetZoom(); $("modal").hidden = false; }
  function closeModal() { $("modal").hidden = true; $("modalImg").removeAttribute("src"); zoom.pts.clear(); }
  const dist = () => { const [a, b] = [...zoom.pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  const stage = $("modalStage");
  stage.addEventListener("pointerdown", (e) => { stage.setPointerCapture(e.pointerId); zoom.pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (zoom.pts.size === 2) { zoom.d0 = dist(); zoom.s0 = zoom.s; } });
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
      if (now - zoom.lastTap < 300) { if (zoom.s > 1) resetZoom(); else { zoom.s = 2.5; applyZoom(); } zoom.lastTap = 0; } else zoom.lastTap = now;
    }
    if (zoom.s <= 1) { zoom.x = 0; zoom.y = 0; applyZoom(); }
  };
  stage.addEventListener("pointerup", endPtr);
  stage.addEventListener("pointercancel", endPtr);
  stage.addEventListener("wheel", (e) => { e.preventDefault(); zoom.s = Math.min(6, Math.max(1, zoom.s * (e.deltaY < 0 ? 1.15 : 0.87))); if (zoom.s === 1) { zoom.x = 0; zoom.y = 0; } applyZoom(); }, { passive: false });
  $("modalClose").addEventListener("click", closeModal);

  // ---------- 이벤트 ----------
  $("copyDevice").addEventListener("click", async () => {
    if (!device) return;
    try { await navigator.clipboard.writeText(device.code); showLock("기기 코드(d1.로 시작하는 긴 코드)를 복사했어요. PC에 보내 주세요.", true); }
    catch { const box = $("deviceFull"); box.hidden = false; box.value = device.code; box.focus(); box.select(); showLock("자동 복사가 안 돼요. 아래 칸의 코드를 길게 눌러 전부 복사해 주세요."); }
  });
  $("unlockBtn").addEventListener("click", () => tryUnlock($("codeInput").value, false));

  function toggleAcc(btn, open) {
    btn.setAttribute("aria-expanded", (open ?? btn.getAttribute("aria-expanded") !== "true") ? "true" : "false");
    setTimeout(updateProgress, 320);
  }
  const smooth = () => (matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth");

  document.addEventListener("click", (e) => {
    const term = e.target.closest(".term");
    if (term) { e.preventDefault(); e.stopPropagation(); openSheet(term.textContent, term.dataset.m, term.dataset.a); return; }
    const acc = e.target.closest(".acc-h");
    if (acc) { toggleAcc(acc); return; }
    const seg = e.target.closest(".seg button");
    if (seg) {
      document.querySelectorAll(".seg button").forEach((b) => b.classList.toggle("on", b === seg));
      document.querySelectorAll("[data-panel]").forEach((p) => { p.hidden = p.dataset.panel !== seg.dataset.seg; });
      updateProgress();
      return;
    }
    const jump = e.target.closest("[data-sec]");
    if (jump) {
      const sec = $(`sec-${jump.dataset.sec}`);
      if (sec) { toggleAcc(sec.querySelector(".acc-h"), true); sec.scrollIntoView({ behavior: smooth(), block: "start" }); sec.classList.add("flash"); setTimeout(() => sec.classList.remove("flash"), 1200); }
      return;
    }
    const go = e.target.closest("[data-goto]");
    if (go) { $(go.dataset.goto)?.scrollIntoView({ behavior: smooth(), block: "start" }); return; }
    const chip = e.target.closest("[data-filter]");
    if (chip) { ls.set("rn.filter", chip.dataset.filter); viewAll(); return; }
    const vb = e.target.closest(".view-toggle button");
    if (vb) {
      const blk = vb.closest(".tblock");
      blk.dataset.view = vb.dataset.v;
      ls.set(`rn.view.${blk.dataset.key}`, vb.dataset.v);
      blk.querySelectorAll(".view-toggle button").forEach((b) => b.classList.toggle("on", b === vb));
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
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (!$("modal").hidden) closeModal();
    if (!$("sheet").hidden) closeSheet();
  });

  // ---------- 시작 ----------
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  (async () => {
    if (!window.crypto?.subtle) { showLock("이 브라우저에서는 암호를 풀 수 없어요. https 주소로 열어 주세요."); return; }
    try { await loadDevice(); } catch { showLock("이 기기에서 기기 키를 만들 수 없어요. 사파리나 크롬 최신 버전으로 열어 주세요."); return; }
    $("deviceCode").textContent = device.fp;
    const saved = ls.get("rn.code");
    if (saved) tryUnlock(saved, true); else showLock("");
  })();
})();
