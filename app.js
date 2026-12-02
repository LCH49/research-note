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
  // 직원 소개: 아이콘(우리만의 기호)·모델. 모델이 바뀌면 여기와 CLAUDE.md를 같이 고친다
  const TEAM = {
    claude: { name: "클로드", role: "지휘·선정·집필·개발", color: "var(--cld)", icon: "✳", model: "Claude Opus 5.5", short: "Opus 5.5", sub: "팩트체크 Haiku 5.5" },
    gemini: { name: "제미나이", role: "수집·자료 조사·이미지 판독", color: "var(--gem)", icon: "✦", model: "gemini-4-carbon-low", short: "Antigravity · Carbon", sub: "구독(AI Pro) · 긴 문서는 carbon-high" },
    codex: { name: "코덱스", role: "설계·분석·이미지 생성·검수", color: "var(--cdx)", icon: "◎", model: "gpt-6.2-sol", short: "GPT-6.2 sol", sub: "ChatGPT 구독" },
  };
  // 공식 로고(Simple Icons 13.21.0, CC0 배포)를 색 원 위에 얹은 SVG. 상표는 각 회사의 것이며 직원을 알아보는 표시로만 쓴다
  const ICON_SVG = {"claude": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 32 32\"><circle cx=\"16\" cy=\"16\" r=\"16\" fill=\"#D97757\"/><g transform=\"translate(7 7) scale(0.75)\"><path fill=\"#FFFFFF\" d=\"m4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z\"/></g></svg>", "gemini": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 32 32\"><circle cx=\"16\" cy=\"16\" r=\"16\" fill=\"#3186FF\"/><g transform=\"translate(7 7) scale(0.75)\"><path fill=\"#FFFFFF\" d=\"M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81\"/></g></svg>", "codex": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 32 32\"><circle cx=\"16\" cy=\"16\" r=\"16\" fill=\"#000000\"/><g transform=\"translate(7 7) scale(0.75)\"><path fill=\"#FFFFFF\" d=\"M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z\"/></g></svg>"};
  const avatar = (k, size = "") => `<span class="avatar ${size}" aria-hidden="true">${ICON_SVG[k] || ""}</span>`;

  let device = null;     // { priv, pub, fp, code }
  let contentKey = null;
  let index = [];        // 전체 목록 (최신 먼저)
  let autoSt = null;     // 평일 자동 브리핑 실행 상태 {date, state, step, msg, time}
  const cache = new Map(); // id → 풀어 둔 리포트
  let currentReport = null;
  let currentMeta = null; // 지금 연 결과물의 목록 정보(다 봤어요 버튼용)

  // ---------- 저장소 (실패해도 앱은 동작) ----------
  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; /* 저장 불가 */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* 저장 불가 */ } },
  };

  // ---------- 다 봤어요 → 보관함 (이 기기에만 저장) ----------
  // 값은 그 결과물의 제목. 같은 id로 새 판이 올라와 제목이 바뀌면 다시 목록에 보인다.
  const DONE_KEY = "rn.done";
  function loadDone() {
    const out = Object.create(null); // __proto__ 같은 id도 안전하게
    try {
      const o = JSON.parse(ls.get(DONE_KEY) || "{}");
      if (o && typeof o === "object" && !Array.isArray(o)) {
        for (const k of Object.keys(o)) if (typeof o[k] === "string") out[k] = o[k];
      }
    } catch { /* 깨진 값은 비운 것으로 */ }
    return out;
  }
  let doneMap = loadDone();
  const isDone = (r) => !!r && typeof doneMap[r.id] === "string" && doneMap[r.id] === String(r.title || "");
  function setDone(r, on) { // 저장에 성공했을 때만 상태를 바꾼다
    const next = Object.assign(Object.create(null), loadDone());
    if (on) next[r.id] = String(r.title || ""); else delete next[r.id];
    if (!ls.set(DONE_KEY, JSON.stringify(next))) return false;
    doneMap = next;
    return true;
  }
  let toastTimer = 0;
  function toast(msg) {
    let t = document.getElementById("toast");
    if (!t) { t = document.createElement("div"); t.id = "toast"; t.className = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
    t.textContent = msg; t.classList.add("on");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("on"), 2200);
  }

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
      autoSt = idx.auto && typeof idx.auto === "object" ? idx.auto : null;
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
    rdFinishReport();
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
      else if (h === "archive") { setTab(""); viewArchive(); }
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

  // ---------- 오늘 브리핑 표시 (평일 10시 자동 실행) ----------
  function todayBriefingHtml() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const today = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const wd = d.getDay();
    const doc = index.find((r) => r.date === today && /뉴스브리핑$/.test(r.id));
    const st = autoSt && autoSt.date === today ? autoSt : null;
    if (doc && isDone(doc)) { // 이미 다 본 오늘 브리핑: 상태만 알리고 보관함으로
      return `<a class="auto-st ok" href="#/archive"><span class="i">✅</span><span class="x"><b>오늘 브리핑 도착 · 다 봤어요</b><span>보관함에 있어요</span></span><span class="ch">›</span></a>`;
    }
    if (doc) {
      if (st && st.state === "fail") { // 오늘 것은 있지만 다시 만들기가 실패한 경우: 실패를 먼저 알리고 있는 브리핑으로 연결
        return `<a class="auto-st fail" href="#/r/${encodeURIComponent(doc.id)}"><span class="i">⚠️</span><span class="x"><b>다시 만들기 실패 · ${esc(st.step)} 단계</b><span>먼저 올라온 브리핑은 열 수 있어요: ${esc(doc.title)}</span></span><span class="ch">›</span></a>`;
      }
      const t = st && st.state === "ok" && /^\d{2}:\d{2}$/.test(st.time) ? ` · ${esc(st.time)}에 올라옴` : "";
      return `<a class="auto-st ok" href="#/r/${encodeURIComponent(doc.id)}"><span class="i">✅</span><span class="x"><b>오늘 브리핑 도착${t}</b><span>${esc(doc.title)}</span></span><span class="ch">›</span></a>`;
    }
    if (st && st.state === "fail") {
      return `<div class="auto-st fail"><span class="i">⚠️</span><span class="x"><b>오늘 브리핑 실패 · ${esc(st.step)} 단계${/^\d{2}:\d{2}$/.test(st.time) ? " · " + esc(st.time) : ""}</b><span>${esc(String(st.msg || "").slice(0, 80))}</span></span></div>`;
    }
    if (wd === 0 || wd === 6) return `<div class="auto-st rest"><span class="i">☕</span><span class="x"><b>주말엔 자동 브리핑이 쉬어요</b><span>월요일 10시쯤 다시 올라와요</span></span></div>`;
    return `<div class="auto-st wait"><span class="i">⏳</span><span class="x"><b>오늘 브리핑 아직 안 왔어요</b><span>보통 평일 10시 10~20분쯤 올라와요. PC가 켜져 있어야 해요</span></span></div>`;
  }

  // ---------- 홈 ----------
  async function fillHomeStats(strip) {
    const meta = index.find((r) => r.kind === "briefing");
    if (!meta) return;

    const date = meta.date;
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    const parsedDate = new Date(`${date}T00:00:00Z`);
    if (!Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) return;

    try {
      let report = cache.get(meta.id);
      if (!report) {
        report = await fetchSealed(`data/${meta.file}`);
        cache.set(meta.id, report);
      }
      if (!strip.isConnected || !/^#\/?$|^$/.test(location.hash) || $("main").hidden) return;
      if (!Array.isArray(report?.stats)) return;

      const items = report.stats.slice(0, 4).filter((stat) => (
        typeof stat?.label === "string" && stat.label.trim() &&
        ((typeof stat.value === "string" && stat.value.trim()) || Number.isFinite(stat.value))
      ));
      if (!items.length) return;

      const statsHtml = items.map((stat) => {
        const sub = typeof stat.sub === "string" && stat.sub.trim() ? `<span class="home-stat-sub">${esc(plain(stat.sub))}</span>` : "";
        return `<span class="home-stat-item"><span>${esc(stat.label)}</span> <b>${esc(stat.value)}</b>${sub}</span>`;
      }).join("");
      const dateLabel = `${date.slice(5, 7)}.${date.slice(8, 10)}`;
      strip.innerHTML = `${statsHtml}<span class="home-stat-source">${esc(dateLabel)} 브리핑 기준</span>`;
      strip.hidden = false;
    } catch {
      strip.hidden = true;
    }
  }

  function viewHome(requestedTab) {
    setBar("리서치 노트", false, false);
    const view = $("view");
    const switchingTab = requestedTab !== undefined;
    const previousStats = switchingTab ? $("homeStats") : null;
    const statsScrollLeft = previousStats?.scrollLeft || 0;
    const previousTabs = switchingTab ? view.querySelector(".home-tabs") : null;
    const tabScrollLeft = previousTabs?.scrollLeft || 0;

    const now = new Date();
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    const dayKey = (date) => [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0"),
    ].join("-");
    const todayKey = dayKey(now);
    const yesterdayKey = dayKey(yesterday);
    const weekdays = ["일", "월", "화", "수", "목", "금", "토"];
    const todayLabel = `${now.getMonth() + 1}월 ${now.getDate()}일 ${weekdays[now.getDay()]}요일`;
    const open = index.filter((r) => !isDone(r));
    const archiveCount = index.length - open.length;
    const todayCount = index.filter((r) => r.date === todayKey).length;
    const categoryCounts = new Map();
    for (const r of open) {
      categoryCounts.set(r.category, (categoryCounts.get(r.category) || 0) + 1);
    }

    const availableCats = CATS.filter((c) => categoryCounts.has(c.key));
    const savedTab = switchingTab ? requestedTab : ls.get("rn.homeTab");
    const selectedTab = availableCats.some((c) => c.key === savedTab) ? savedTab : "";
    const filteredOpen = selectedTab ? open.filter((r) => r.category === selectedTab) : open;

    const unreadGroups = new Map();
    for (const r of filteredOpen.slice(0, 8)) {
      const validDate = /^\d{4}-\d{2}-\d{2}$/.test(r.date) && dayKey(new Date(`${r.date}T12:00:00`)) === r.date;
      const key = validDate ? r.date : "";
      if (!unreadGroups.has(key)) unreadGroups.set(key, []);
      unreadGroups.get(key).push(r);
    }
    const groupLabel = (key) => {
      if (key === todayKey) return "오늘";
      if (key === yesterdayKey) return "어제";
      if (!key) return "날짜 미상";
      const date = new Date(`${key}T12:00:00`);
      return `${date.getMonth() + 1}.${date.getDate()} (${weekdays[date.getDay()]})`;
    };
    const categoryIcon = (c) => (
      `<span class="home-icon" style="background-color:${esc(c.bg)}" aria-hidden="true">${esc(c.icon)}</span>`
    );
    const tabHtml = (key, label, icon = "") => `
      <button type="button" class="home-tab" data-home-tab="${esc(key)}" aria-pressed="${esc(key === selectedTab)}">
        ${icon}<span>${esc(label)}</span>
      </button>`;
    const tabs = tabHtml("", "전체") + availableCats.map((c) => tabHtml(c.key, c.name, categoryIcon(c))).join("");

    let continueCard = "";
    for (const r of open) {
      const ratio = rdLoadPosition(r.id); // 읽기 화면과 같은 검사(5~95%만)
      if (ratio === null) continue;
      const percent = Math.round(ratio * 100);
      continueCard = `<a class="home-continue" href="#/r/${esc(encodeURIComponent(r.id))}">
        <span class="home-continue-label">이어 읽기 · ${esc(percent)}% 읽음</span>
        <strong class="home-continue-title">${esc(r.title)}</strong>
        <span class="home-continue-track" aria-hidden="true">
          <span class="home-continue-fill" style="width:${esc(percent)}%"></span>
        </span>
      </a>`;
      break;
    }

    const recentCards = filteredOpen.slice(0, 5).map((r) => {
      const c = catOf(r);
      return `<a class="home-recent-card" href="#/r/${esc(encodeURIComponent(r.id))}">
        <span class="home-recent-category">${categoryIcon(c)}<span>${esc(c.name)}</span></span>
        <strong class="home-recent-title">${esc(r.title)}</strong>
        <span class="home-recent-date">${esc(dotDate(typeof r.date === "string" ? r.date : "") || "날짜 미상")}</span>
      </a>`;
    }).join("");
    const categoryRows = CATS.map((c) => {
      const count = categoryCounts.get(c.key) || 0;
      return `<a class="home-category-row${count === 0 ? " home-category-empty" : ""}" href="#/c/${esc(encodeURIComponent(c.key))}">
        ${categoryIcon(c)}
        <span class="home-category-name">${esc(c.name)}</span>
        <strong class="home-category-count">${esc(count)}개</strong>
        <span class="home-chevron" aria-hidden="true">›</span>
      </a>`;
    }).join("");
    const unreadLists = Array.from(unreadGroups, ([key, items]) => `
      <div class="home-day-group">
        <h3 class="home-day-title">${esc(groupLabel(key))}</h3>
        ${listHtml(items)}
      </div>
    `).join("");
    const teamMembers = Object.entries(TEAM).map(([key, member]) => `
      <span class="ts-m">${avatar(key, "sm")}<span class="ts-t">
        <b>${esc(member.name)}</b><span>${esc(member.short)}</span>
      </span></span>
    `).join("");

    view.innerHTML = `<div class="home-view">
      <div id="homeStats" class="home-stats" role="region" aria-label="브리핑 지표" tabindex="0" hidden></div>
      <section class="home-summary">
        <p class="home-summary-date">${esc(todayLabel)}</p>
        <h1 class="home-summary-title">안 읽은 결과물 <strong>${esc(open.length)}</strong>개</h1>
        <p class="home-summary-detail">보관함 ${esc(archiveCount)}개 · 오늘 올라온 ${esc(todayCount)}개</p>
      </section>
      <div class="home-tabs" role="group" aria-label="분야 선택">${tabs}</div>
      <div class="home-briefing">${todayBriefingHtml()}</div>
      ${continueCard}
      ${recentCards ? `<section class="home-section">
        <h2 class="home-section-title">새로 올라온 것</h2>
        <div class="home-recent-track">${recentCards}</div>
      </section>` : ""}
      ${selectedTab ? "" : `<section class="home-section">
        <h2 class="home-section-title">분야</h2>
        <div class="home-category-list">${categoryRows}</div>
      </section>`}
      <section class="home-section home-unread">
        <div class="home-section-header">
          <h2 class="home-section-title">안 읽은 결과물</h2>
          <a href="#/all">모두 보기</a>
        </div>
        ${unreadLists || `<p class="empty card">모두 다 봤어요. 새 결과물이 올라오면 여기에 보여요.</p>`}
      </section>
      <a class="archive-link home-archive" href="#/archive">
        <span aria-hidden="true">🗂</span><span>보관함 <b>${esc(archiveCount)}</b>개</span>
        <span class="ch" aria-hidden="true">›</span>
      </a>
      <a class="team-strip home-team" href="#/team">${teamMembers}</a>
    </div>`;

    const stats = $("homeStats");
    if (previousStats) {
      stats.replaceWith(previousStats);
      previousStats.scrollLeft = statsScrollLeft;
    } else {
      void fillHomeStats(stats);
    }
    if (switchingTab) {
      const tabTrack = view.querySelector(".home-tabs");
      tabTrack.scrollLeft = tabScrollLeft;
      tabTrack.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
    }
  }

  // ---------- 전체 (태그·분야 칩) ----------
  function viewAll() {
    setBar("전체", false, false);
    const open = index.filter((r) => !isDone(r));
    const tags = new Map();
    open.forEach((r) => (r.tags || []).forEach((t) => tags.set(t, (tags.get(t) || 0) + 1)));
    let filter = ls.get("rn.filter") || "";
    if (filter && !CAT[filter.slice(2)] && !tags.has(filter.slice(2))) filter = "";
    const chips = [`<button class="chip${filter ? "" : " on"}" data-filter="">전체 ${open.length}</button>`]
      .concat(CATS.filter((c) => open.some((r) => r.category === c.key)).map((c) => `<button class="chip${filter === "c:" + c.key ? " on" : ""}" data-filter="c:${c.key}">${c.icon} ${esc(c.name)}</button>`))
      .concat([...tags.keys()].sort((a, b) => tags.get(b) - tags.get(a)).map((t) => `<button class="chip${filter === "t:" + t ? " on" : ""}" data-filter="t:${esc(t)}">#${esc(t)}</button>`));
    const items = open.filter((r) => !filter || (filter.startsWith("c:") ? r.category === filter.slice(2) : (r.tags || []).includes(filter.slice(2))));
    $("view").innerHTML = `<div class="big-title">안 읽은 결과물</div><div class="chips" id="filterChips">${chips.join("")}</div>${items.length ? listHtml(items) : `<p class="empty card">모두 다 봤어요.</p>`}
      <a class="archive-link" href="#/archive">🗂 보관함 <b>${index.length - open.length}</b>개 <span class="ch">›</span></a>`;
  }

  // ---------- 보관함 (다 본 결과물) ----------
  function updateArchiveResults() {
    const activeTab = $("ar-tabs").querySelector('[aria-pressed="true"]').dataset.arTab;
    const query = plain($("ar-search").value).normalize("NFC").toLowerCase();
    const items = index.filter((r) => {
      if (!isDone(r) || (activeTab !== "all" && r.category !== activeTab)) return false;
      if (!query) return true;
      const tags = Array.isArray(r.tags) ? r.tags : [];
      return [r.title, r.topic || catOf(r).name, ...tags].some((field) => {
        return plain(field).normalize("NFC").toLowerCase().includes(query);
      });
    });

    const results = $("ar-results");
    if (!items.length) {
      results.innerHTML = index.some(isDone)
        ? '<p class="empty card">찾는 결과물이 없어요</p>'
        : '<p class="empty card">아직 보관한 결과물이 없어요. 결과물 맨 아래 "다 봤어요"를 누르면 여기로 와요.</p>';
      return;
    }

    const weekStart = new Date();
    weekStart.setHours(0, 0, 0, 0);
    weekStart.setDate(weekStart.getDate() - (weekStart.getDay() + 6) % 7);
    const lastWeekStart = new Date(weekStart);
    lastWeekStart.setDate(lastWeekStart.getDate() - 7);
    const nextWeekStart = new Date(weekStart);
    nextWeekStart.setDate(nextWeekStart.getDate() + 7);

    const groups = new Map();
    for (const r of items) {
      const label = archiveDateLabel(r.date, lastWeekStart, weekStart, nextWeekStart);
      if (!groups.has(label)) groups.set(label, []);
      groups.get(label).push(r);
    }

    results.innerHTML = [...groups].map(([label, rows]) => `
      <section>
        <h2 class="ar-group-title">${esc(label)}</h2>
        ${listHtml(rows)}
      </section>`).join("");
  }

  function archiveDateLabel(value, lastWeekStart, weekStart, nextWeekStart) {
    const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!parts) return "날짜 미상";

    const [, year, month, day] = parts.map(Number);
    const date = new Date(`${value}T12:00:00`);
    if (date.getFullYear() !== year || date.getMonth() + 1 !== month || date.getDate() !== day) {
      return "날짜 미상";
    }

    if (date >= weekStart && date < nextWeekStart) return "이번 주";
    if (date >= lastWeekStart && date < weekStart) return "지난주";
    return `${year}년 ${month}월`;
  }

  function viewArchive() {
    setBar("보관함", true, false);

    const items = index.filter(isDone);
    const categories = CATS.filter((c) => items.some((r) => r.category === c.key));
    const tabs = [{ key: "all", name: "전체" }, ...categories];
    const savedTab = ls.get("rn.arTab");
    const activeTab = tabs.some((tab) => tab.key === savedTab) ? savedTab : "all";

    const chips = tabs.map(({ key, name }) => {
      const pressed = key === activeTab;
      return `<button type="button" class="chip${pressed ? " on" : ""}" data-ar-tab="${esc(key)}" aria-pressed="${esc(pressed)}">${esc(name)}</button>`;
    }).join("");

    // 삭제 요청문은 검색과 분야 선택을 적용하기 전의 전체 보관함을 사용한다.
    const lines = items.map((r) => {
      const id = String(r.id ?? "").replace(/[\r\n]+/g, " ");
      const title = String(r.title ?? "").replace(/[\r\n]+/g, " ");
      return `- ${esc(id)} | ${esc(title)}`;
    });

    $("view").innerHTML = `
      <label class="sr" for="ar-search">보관함 검색</label>
      <input type="search" id="ar-search" class="ar-search" placeholder="제목·주제·태그 검색" autocomplete="off">
      <div id="ar-tabs" class="chips ar-tabs" role="group" aria-label="보관함 분야">${chips}</div>
      <p class="muted small ar-note">다 본 결과물 ${esc(items.length)}개 · 이 폰에만 저장돼요. 열어서 “다시 꺼내기”를 누르면 목록으로 돌아가요.</p>
      <div id="ar-results" class="ar-results"></div>
      ${items.length ? `
        <div class="purge-box">
          <button type="button" class="purge-btn">보관함 전부 지우기 요청</button>
          <p class="purge-help">① 복사 → ② PC의 Claude 앱, 늘 쓰던 그 대화로 돌아가기 → ③ 붙여넣고 보내기<br>
            PC가 켜져 있어야 처리돼요. 지운 뒤에도 PC 보관 폴더에서 되살릴 수 있어요.</p>
          <p class="purge-help ar-purge-note">새 대화가 아니라 원래 대화에 붙여넣어야 처리돼요</p>
          <div class="purge-fallback" hidden>
            <p id="purge-copy-help" class="purge-help">자동으로 복사하지 못했어요. 선택된 글을 복사해 PC의 Claude 앱에서 늘 쓰던 그 대화에 붙여넣고 보내 주세요.</p>
            <textarea class="purge-text" rows="5" readonly aria-label="보관함 삭제 요청문" aria-describedby="purge-copy-help">보관함 삭제:\n${lines.join("\n")}</textarea>
          </div>
        </div>` : ""}`;

    $("ar-search").addEventListener("input", updateArchiveResults);
    updateArchiveResults();
  }

  // ---------- 팀 ----------
  function viewTeam() {
    setBar("팀", false, false);
    let h = `<div class="big-title">우리 AI 팀</div><p class="muted small" style="margin:0 4px">PC의 클로드가 지휘하고, 제미나이와 코덱스가 일을 나눠 맡아요.</p>`;
    Object.entries(TEAM).forEach(([k, m]) => {
      const jobs = [];
      index.forEach((r) => (r.team || []).filter((t) => t.who === k).forEach((t) => jobs.push({ r, t })));
      h += `<div class="card member"><div class="member-h">${avatar(k)}
        <div><div class="nm">${m.name}</div><div class="rl">${m.role}</div></div><div class="cnt"><b>${jobs.length}</b><span>참여</span></div></div>
        <div class="model-row"><span class="model-pill" style="color:${m.color}">${esc(m.model)}</span><span class="muted small">${esc(m.sub)}</span></div>
        ${jobs.slice(0, 4).map(({ r, t }) => `<a class="task" href="#/r/${encodeURIComponent(r.id)}"><b>${esc(t.role)}</b><span>${esc(dotDate(r.date))} · ${esc(r.title)}</span></a>`).join("")}
        ${jobs.length ? "" : `<p class="muted small" style="margin:0">아직 기록된 작업이 없어요.</p>`}</div>`;
    });
    $("view").innerHTML = h;
  }

  // ---------- 분야 방 ----------
  function viewCategory(key) {
    const c = CAT[key] || CAT.briefing;
    setBar(c.name, true, false);
    const all = index.filter((r) => r.category === c.key);
    const items = all.filter((r) => !isDone(r));
    const nDone = all.length - items.length;
    const hint = nDone ? "이 분야는 모두 다 봤어요." : ({ blog: "블로그 글을 만들면 여기에 쌓여요.", proposal: "제안서·기획서를 만들면 여기에 쌓여요." }[c.key] || "결과물을 만들면 여기에 쌓여요.");
    $("view").innerHTML = `<div class="big-title">${c.icon} ${esc(c.name)}</div><p class="muted small" style="margin:0 4px">안 읽은 ${items.length}개${nDone ? ` · 보관함 ${nDone}개` : ""} · PC 채팅에서 "앱으로 올려 줘"라고 하면 추가돼요</p>
      ${items.length ? listHtml(items) : `<p class="empty card">${hint}</p>`}${nDone ? `<a class="archive-link" href="#/archive">🗂 보관함 보기 <span class="ch">›</span></a>` : ""}`;
  }

  // ---------- 읽기 화면 도우미 (v12 코덱스 코드) ----------
  const rdSizes = new Map([
    ["s", "작게"],
    ["m", "보통"],
    ["l", "크게"],
  ]);
  let rdReading = null;
  let rdPendingPosition = null;
  let rdPositionTimer = 0;
  let rdUndo = null;
  let rdUndoTimer = 0;

  function rdLoadPosition(id) {
    const saved = ls.get(`rn.read.${id}`);
    if (!/^(?:0(?:\.\d{1,3})?|1(?:\.0{1,3})?)$/.test(saved ?? "")) return null;
    const ratio = Number(saved);
    return ratio >= 0.05 && ratio <= 0.95 ? ratio : null;
  }

  function rdScrollRange() {
    const scroller = document.scrollingElement || document.documentElement;
    return Math.max(0, scroller.scrollHeight - scroller.clientHeight);
  }

  function rdFlushPosition() {
    clearTimeout(rdPositionTimer);
    rdPositionTimer = 0;
    const pending = rdPendingPosition;
    rdPendingPosition = null;
    if (pending) ls.set(`rn.read.${pending.id}`, pending.ratio);
  }

  function rdOnScroll() {
    if (!rdReading || location.hash !== rdReading.hash) return;
    // 첫 탭(핵심 브리핑·대본)에서 읽은 위치만 저장한다(다른 탭은 높이가 달라 위치가 어긋남)
    const segOn = document.querySelector("#view .seg button.on");
    if (segOn && segOn !== document.querySelector("#view .seg button")) return;
    const max = rdScrollRange();
    if (max <= 0) return;
    const ratio = Math.max(0, Math.min(1, window.scrollY / max));
    rdPendingPosition = { id: rdReading.id, ratio: ratio.toFixed(3) };
    if (!rdPositionTimer) rdPositionTimer = setTimeout(rdFlushPosition, 500);
  }

  function rdFinishReport() {
    rdFlushPosition();
    rdReading = null;
    currentMeta = null;
    currentReport = null;
    $("view").removeAttribute("data-fs");
  }

  addEventListener("scroll", rdOnScroll, { passive: true });
  addEventListener("pagehide", rdFlushPosition);

  function rdControlsHtml(size, position) {
    const buttons = Array.from(rdSizes, ([key, label]) => `
      <button type="button" data-rd-fs="${esc(key)}" aria-label="${esc("글자 " + label)}" aria-pressed="${key === size}">가</button>
    `).join("");
    return `<div class="rd-controls">
      <div class="rd-sizes" role="group" aria-label="글자 크기">${buttons}</div>
      ${position === null ? "" : `<button type="button" class="rd-resume" data-rd-resume>읽던 곳으로 이동</button>`}
    </div>`;
  }

  function rdAppendTerms(view, report) {
    const terms = new Map();
    for (const term of view.querySelectorAll(".term")) {
      const name = term.textContent;
      if (name && !terms.has(name)) terms.set(name, [term.dataset.m, term.dataset.a]);
    }

    // 제목과 요약 결론은 아코디언 버튼 안에 있어 용어 버튼으로 표시하지 않는다.
    const pattern = new RegExp(TERM_RE.source, TERM_RE.flags);
    for (const section of report.kind === "briefing" ? report.sections || [] : []) {
      for (const text of [section.title, section.conclusion]) {
        for (const match of String(text ?? "").matchAll(pattern)) {
          const name = plain(match[1]);
          if (name && !terms.has(name)) terms.set(name, [plain(match[2]), plain(match[3])]);
        }
      }
    }
    if (!terms.size) return;

    const buttons = Array.from(terms, ([name, [meaning, analogy]]) => `
      <button type="button" class="term rd-term" data-m="${esc(meaning)}" data-a="${esc(analogy)}">${esc(name)}</button>
    `).join("");
    view.insertAdjacentHTML("beforeend", `<section class="card rd-glossary">
      <h2>이 글의 용어 ${esc(terms.size)}개</h2>
      <div class="rd-terms">${buttons}</div>
    </section>`);
  }

  function rdArticlesHtml(articles) {
    const fields = new Map();
    const rows = articles.map((article, i) => {
      const field = article.field || "기타";
      if (!fields.has(field)) fields.set(field, String(fields.size));
      const url = safeUrl(article.link);
      const title = url
        ? `<a class="rd-article-title" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(article.title)}</a>`
        : `<b class="rd-article-title">${esc(article.title)}</b>`;
      const meta = [article.source, article.time].filter(Boolean).join(" · ");
      const badge = Object.prototype.hasOwnProperty.call(BADGE, article.badge) ? fmt(`[[${article.badge}]]`) : "";
      return `<li class="art rd-article" data-rd-field="${esc(fields.get(field))}">
        <span class="rd-article-number" aria-hidden="true">${esc(i + 1)}</span>
        <div class="rd-article-text">
          ${title}
          <span class="meta">${esc(meta)}${badge ? ` ${badge}` : ""}</span>
          ${article.point ? `<details class="rd-article-point"><summary>기사 요점</summary><div>${fmt(article.point)}</div></details>` : ""}
        </div>
      </li>`;
    }).join("");

    const chips = [`<button type="button" class="chip on" data-rd-field-chip="" aria-pressed="true">전체</button>`];
    for (const [field, key] of fields) {
      chips.push(`<button type="button" class="chip" data-rd-field-chip="${esc(key)}" aria-pressed="false">${esc(field)}</button>`);
    }
    return `<section class="rd-articles">
      <div class="sec-h"><h3>기사 목록</h3><span class="muted small" data-rd-article-count aria-live="polite">${esc(articles.length)}개</span></div>
      <div class="rd-article-chips" role="group" aria-label="기사 분야">${chips.join("")}</div>
      <ol class="rd-article-list">${rows}</ol>
    </section>`;
  }

  function rdClearUndo() {
    clearTimeout(rdUndoTimer);
    rdUndoTimer = 0;
    rdUndo = null;
    $("rdArchiveToast")?.remove();
  }

  function rdShowUndo(meta) {
    rdClearUndo();
    rdUndo = { meta, expires: Date.now() + 4000 };
    document.body.insertAdjacentHTML("beforeend", `<div class="rd-archive-toast" id="rdArchiveToast">
      <span role="status">보관함으로 옮겼어요</span>
      <button type="button" data-rd-undo>되돌리기</button>
    </div>`);
    rdUndoTimer = setTimeout(rdClearUndo, 4000);
  }

  // ---------- 결과물 화면 ----------
  async function viewReport(id, my) {
    const view = $("view");
    const meta = index.find((r) => r.id === id);
    if (!meta) {
      setBar("결과물", true, true);
      view.innerHTML = `<p class="empty card">이 결과물을 찾을 수 없어요.</p>`;
      return;
    }

    const c = catOf(meta);
    setBar(c.name, true, true);
    view.replaceChildren();
    let r = cache.get(id);
    if (!r) {
      $("loading").hidden = false;
      try {
        r = await fetchSealed(`data/${meta.file}`);
      } catch (e) {
        if (my !== routeSeq) return;
        showError(e.message === "key" ? "이 결과물은 지금 열쇠로 열 수 없어요. 새 승인 코드가 필요할 수 있어요." : "이 결과물을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.");
        return;
      }
      cache.set(id, r);
    }
    if (my !== routeSeq) return;

    $("loading").hidden = true;
    r = { category: meta.category, kind: meta.kind || "briefing", ...r };
    const archived = isDone(meta);
    const savedSize = ls.get("rn.fs");
    const size = rdSizes.has(savedSize) ? savedSize : "m";
    const position = archived ? null : rdLoadPosition(id);
    ls.set("rn.last", id);

    let h = `<div class="r-head">
      <span class="pill-cat" style="background:${esc(c.bg)}">${esc(c.icon)} ${esc(c.name)}</span>
      <h1>${esc(r.title)}</h1>
      <div class="meta">${esc(dotDate(r.date))}${r.topic ? " · " + esc(r.topic) : ""}</div>
      ${r.subtitle ? `<div class="meta">${esc(r.subtitle)}</div>` : ""}
    </div>`;
    h += rdControlsHtml(size, position);
    if (r.team?.length) {
      h += `<div class="card teamlog"><div class="tl-h">팀 작업 기록</div>${r.team.map((t) => {
        const known = Object.prototype.hasOwnProperty.call(TEAM, t.who);
        const name = known ? TEAM[t.who].name : t.who;
        const icon = known ? avatar(t.who, "xs") : `<span class="dot d-${esc(t.who)}"></span>`;
        return `<div class="tl"><span class="who">${icon}${esc(name)}</span><span class="role">${esc(t.role)}</span>${t.detail ? `<span class="det">${esc(t.detail)}</span>` : ""}</div>`;
      }).join("")}</div>`;
    }

    const kind = r.kind;
    const segs = kind === "briefing" ? [["brief", "핵심 브리핑"], ["data", "표·차트"], ["check", "체크·제안"]]
      : kind === "video" ? [["script", "대본·큐시트"], ...(r.subtitles?.length ? [["subs", "자막"]] : []), ...(r.images?.length ? [["thumbs", "썸네일"]] : [])]
      : [];
    if (segs.length > 1) {
      h += `<div class="seg" role="tablist">${segs.map(([k, label], i) => `<button type="button" data-seg="${esc(k)}" class="${i ? "" : "on"}">${esc(label)}</button>`).join("")}</div>`;
    }
    if (kind === "briefing") {
      h += panelBrief(r) + panelData(r) + panelCheck(r);
    } else if (kind === "video") {
      h += `<div class="panel" data-panel="script">${docHtml(r)}</div>`;
      if (r.subtitles?.length) {
        h += `<div class="panel" data-panel="subs" hidden><div class="card cues">${r.subtitles.map((s) => `<div class="cue"><span class="tm">${esc(s.t)}</span><span>${esc(s.text)}</span></div>`).join("")}</div></div>`;
      }
      if (r.images?.length) h += `<div class="panel" data-panel="thumbs" hidden>${galleryHtml(r.images)}</div>`;
    } else if (kind === "gallery") {
      h += galleryHtml(r.images || []) + (r.blocks?.length ? docHtml(r) : "");
    } else {
      h += docHtml(r);
    }
    if (r.footer && kind !== "briefing") h += `<p class="footer-note">${fmt(r.footer)}</p>`;

    view.dataset.fs = size;
    view.innerHTML = h;
    view.querySelectorAll("img[data-img]").forEach((img) => {
      const [kindKey, n] = img.dataset.img.split(":");
      const src = (kindKey === "chart" ? r.charts : r.images)?.[Number(n)]?.src || "";
      if (IMG_RE.test(src)) img.src = src;
      else img.replaceWith(Object.assign(document.createElement("p"), { className: "empty", textContent: "그림 형식이 올바르지 않아 표시하지 않았어요." }));
    });
    rdAppendTerms(view, r);
    view.insertAdjacentHTML("beforeend", archived
      ? `<div class="done-box"><p class="muted small">보관함에 있는 결과물이에요.</p><button type="button" class="done-btn undo" data-done="0">↩ 목록으로 다시 꺼내기</button></div>`
      : `<div class="done-box"><button type="button" class="done-btn" data-done="1">✓ 다 봤어요 · 보관함으로</button><p class="muted small">보관함에서 다시 꺼낼 수 있어요.</p></div>`);

    currentReport = r;
    currentMeta = meta;
    rdReading = archived ? null : { id, hash: location.hash, position };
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
    const saved = ls.get(`rn.view.${key}`);
    // 저장값은 'cards'·'table'만 믿는다(조작된 값이 HTML 속성에 들어가지 않게)
    const view = saved === "cards" || saved === "table" ? saved : (small && t.columns.length > 2 ? "cards" : "table");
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
    if (r.summary?.length) {
      h += `<div class="card hero3"><div class="h">📌 오늘의 핵심 3줄</div><ol>${r.summary.map((s, n) => `<li><span class="n">${esc(n + 1)}</span><div><b>${fmt(s.head)}</b>${fmt(s.body)}</div></li>`).join("")}</ol></div>`;
    }

    const chips = [];
    (r.sections || []).forEach((s, i) => (s.chips || []).forEach((c) => {
      if (!chips.some((x) => x.c === c)) chips.push({ c, i });
    }));
    if (chips.length) {
      h += `<div class="jump">${chips.map((x) => `<button type="button" data-sec="${esc(x.i)}">${esc(x.c)}</button>`).join("")}</div>`;
    }
    if (r.notice) h += `<p class="notice">${fmt(r.notice)}</p>`;
    (r.sections || []).forEach((s, i) => {
      const body = (s.paras || []).map((p) => `<p>${fmt(p)}</p>`).join("") + (s.opinion ? `<div class="opinion">${fmt(s.opinion)}</div>` : "");
      h += accordion(`sec-${i}`, esc(plain(s.title)), esc(plain(s.conclusion) || firstSentence((s.paras || [])[0])), body);
    });
    if (r.articles?.length) h += rdArticlesHtml(r.articles);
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

  document.addEventListener("click", async (e) => {
    const archiveTab = e.target.closest("#ar-tabs button[data-ar-tab]");
    if (archiveTab) {
      const tabs = $("ar-tabs").querySelectorAll("button[data-ar-tab]");
      if (archiveTab.getAttribute("aria-pressed") === "true") return;

      ls.set("rn.arTab", archiveTab.dataset.arTab);
      for (const tab of tabs) {
        const pressed = tab === archiveTab;
        tab.classList.toggle("on", pressed);
        tab.setAttribute("aria-pressed", String(pressed));
      }
      updateArchiveResults();
      return;
    }
    const purge = e.target.closest(".purge-btn");
    if (purge) {
      const box = purge.closest(".purge-box");
      const fallback = box.querySelector(".purge-fallback");
      const requestText = fallback.querySelector(".purge-text");
      try {
        await navigator.clipboard.writeText(requestText.value);
      } catch {
        if (box.isConnected) {
          fallback.hidden = false;
          requestText.focus();
          requestText.select();
        }
        return;
      }
      if (box.isConnected) {
        fallback.hidden = true;
        toast("복사했어요. PC의 Claude 앱에서 늘 쓰던 그 대화에 붙여넣고 보내 주세요.");
      }
      return;
    }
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
    const sizeButton = e.target.closest("#view [data-rd-fs]");
    if (sizeButton && currentMeta) {
      const size = sizeButton.dataset.rdFs;
      if (!rdSizes.has(size)) return;
      $("view").dataset.fs = size;
      sizeButton.closest(".rd-sizes").querySelectorAll("[data-rd-fs]").forEach((button) => {
        button.setAttribute("aria-pressed", String(button === sizeButton));
      });
      if (!ls.set("rn.fs", size)) toast("글자 크기 설정을 저장하지 못했어요.");
      updateProgress();
      return;
    }

    const resume = e.target.closest("#view [data-rd-resume]");
    if (resume && rdReading?.position != null && rdReading.hash === location.hash) {
      // 위치는 첫 탭 기준으로 저장했으니 첫 탭으로 돌려놓고 이동한다
      const firstSeg = document.querySelector("#view .seg button");
      if (firstSeg && !firstSeg.classList.contains("on")) firstSeg.click();
      window.scrollTo({ top: rdReading.position * rdScrollRange(), behavior: smooth() });
      return;
    }

    const articleChip = e.target.closest("[data-rd-field-chip]");
    if (articleChip) {
      const section = articleChip.closest(".rd-articles");
      const field = articleChip.dataset.rdFieldChip;
      section.querySelectorAll("[data-rd-field-chip]").forEach((button) => {
        button.classList.toggle("on", button === articleChip);
        button.setAttribute("aria-pressed", String(button === articleChip));
      });
      let count = 0;
      section.querySelectorAll("[data-rd-field]").forEach((row) => {
        row.hidden = field !== "" && row.dataset.rdField !== field;
        if (!row.hidden) count += 1;
      });
      section.querySelector("[data-rd-article-count]").textContent = `${count}개`;
      updateProgress();
      return;
    }

    const undo = e.target.closest("#rdArchiveToast [data-rd-undo]");
    if (undo) {
      if (!rdUndo || Date.now() >= rdUndo.expires) {
        rdClearUndo();
        return;
      }
      if (!setDone(rdUndo.meta, false)) {
        toast("저장하지 못했어요. 이 브라우저의 저장 공간을 확인해 주세요.");
        return;
      }
      rdClearUndo();
      toast("목록으로 다시 꺼냈어요.");
      // 다른 결과물을 읽는 중이면 화면을 다시 그리지 않는다(스크롤·탭 유지)
      if (!location.hash.startsWith("#/r/")) route();
      return;
    }

    const done = e.target.closest("#view [data-done]");
    if (done && currentMeta) {
      const meta = currentMeta;
      const on = done.dataset.done === "1";
      if (!setDone(meta, on)) {
        toast("저장하지 못했어요. 이 브라우저의 저장 공간이 막혀 있어요.");
        return;
      }
      if (on) {
        clearTimeout(rdPositionTimer);
        rdPositionTimer = 0;
        rdPendingPosition = null;
        rdReading = null;
        ls.del(`rn.read.${meta.id}`);
        rdShowUndo(meta);
        location.hash = "#/";
      } else {
        if (rdUndo?.meta.id === meta.id) rdClearUndo();
        toast("목록으로 다시 꺼냈어요.");
        route();
      }
      return;
    }
    const homeTab = e.target.closest(".home-tabs button[data-home-tab]");
    if (homeTab) {
      if (homeTab.getAttribute("aria-pressed") === "true") return;
      const key = homeTab.dataset.homeTab;
      if (key !== "" && !CATS.some((c) => c.key === key && index.some((r) => r.category === key && !isDone(r)))) return;
      ls.set("rn.homeTab", key);
      viewHome(key);
      return;
    }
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
