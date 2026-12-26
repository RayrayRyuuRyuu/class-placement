/* ══ 1. 기본 상태 & 상수 ══ */
const NUM_G3 = 11;
const NUM_G4 = 10;
const G4_SYMBOLS = ['가', '나', '다', '라', '마', '바', '사', '아', '자', '차'];

let g3Data = {};
for(let i=1; i<=NUM_G3; i++) g3Data[i] = [];

let g4Data = {};
G4_SYMBOLS.forEach(s => g4Data[s] = []);

let g4SortOrder = 'score'; // 'score' or 'name'

function setG4Sort(order){
  g4SortOrder = order;
  document.getElementById('btnSortScore').style.background = order === 'score' ? '#e2e8f0' : '#fff';
  document.getElementById('btnSortName').style.background = order === 'name' ? '#e2e8f0' : '#fff';
  renderBoard();
}

function sortStudentList(list){
  const copy = list.slice();
  copy.sort((a, b) => {
    if(!!a.isTrans !== !!b.isTrans) return a.isTrans ? 1 : -1;
    if(g4SortOrder === 'name'){
      return a.name.localeCompare(b.name, 'ko');
    } else {
      if(!!a.isModel !== !!b.isModel) return a.isModel ? -1 : 1;
      const diff = calcStudentScore(b) - calcStudentScore(a);
      if(diff !== 0) return diff;
      return a.name.localeCompare(b.name, 'ko');
    }
  });
  return copy;
}


let curClass = 1;
let curStep = 1;
let viewLayout = window.innerWidth <= 900 ? 'single' : 'all'; // 모바일은 기본 1반씩 보기
let viewMode = '4th';   // '4th' or '3rd'
let curSingleG4 = '가';

let activePlusStudentId = null;
let tapSwapSource = null;
let dragSource = null;   // 드래그·터치 스왑의 출발 카드 (선언 누락으로 일반 클릭이 오류나던 문제 수정)

/* ══ 2. 탭 이동 ══ */
function goStep(step){
  curStep = step;
  if(step !== 2) swapRecSource = null;
  document.querySelectorAll('.step-btn').forEach((b, i) => {
    b.classList.toggle('active', i + 1 === step);
  });
  document.querySelectorAll('.panel').forEach((p, i) => {
    p.classList.toggle('active', i + 1 === step);
  });

  const bBar = document.getElementById('bottomBar');
  const bAct = document.getElementById('bottomActionWrap');
  if(step === 1){
    bBar.style.display = 'flex';
    // 1단계로 돌아오면(탭 바가 다시 보일 때) 활성 반 탭이 가운데에 오도록 맞춘다.
    requestAnimationFrame(() => { if(curStep === 1) scrollActiveClassTabIntoView(document.getElementById('g3Tabs')); });
  } else if(step === 2){
    bBar.style.display = 'none';
    document.getElementById('btnLayoutAll').style.background = viewMode === '4th' && viewLayout === 'all' ? '#e2e8f0' : '#fff';
    document.getElementById('btnLayoutSingle').style.background = viewMode === '4th' && viewLayout === 'single' ? '#e2e8f0' : '#fff';
    document.getElementById('g4SingleTabs').style.display = (viewMode === '4th' && viewLayout === 'single') ? 'flex' : 'none';
    if(viewMode === '4th' && viewLayout === 'single') renderG4SingleTabs();
    renderBoard();
  } else {
    bBar.style.display = 'none';
  }
  updateFooterStats();
}


/* ══ 로컬 저장 + Supabase 로그인·실시간 동기화 ══
   - 로그인(Supabase Auth)한 선생님만 서버 자료를 읽고 쓸 수 있다. (서버 쪽 잠금은 supabase-setup.sql)
   - 저장에 실패한 내용은 '저장 대기'로 남겨 두고, 성공할 때까지 다시 시도한다.
   - 저장할 때마다 서버의 최신 자료와 학생·항목 단위로 합쳐, 동시에 고쳐도 서로 덮어쓰지 않는다. */
const SB_URL = 'https://qnvtnbeoqnbykwmqlasp.supabase.co';
const SB_KEY = 'sb_publishable_g6ueqIKFG3WiRBcqoHUvYg_YDoqb9tQ';   // 공개용 키(코드에 있어도 되는 키)
const SB_TABLE = 'class_placement_state';
// Supabase에 만들어 둔 공용 교사 계정의 이메일. 비밀번호는 절대 코드에 적지 않는다.
const AUTH_EMAIL = 'class_t@example.com';

const LOCAL_KEY = 'class_placement_db_v1';
const SYNC_KEY = 'class_placement_sync_v2';
const WIPE_ROW = 'wipe_marker';
const G4_ROW = 'g4_map';

let sbClient = null;
let sbChannel = null;
let cloudPollTimer = null;
let cloudInitialLoaded = false;   // 서버 최신 자료를 한 번 받기 전에는 업로드하지 않는다
let cloudLoading = false;
let cloudFailed = false;
let needsListRender = false;      // 입력 중이라 미뤄 둔 화면 갱신

let g4Map = {};                   // 학생 id → 배정 반(가~차). 2단계 배정의 원본
let dirtyRows = {};               // 아직 서버에 저장되지 않은 행 { key: { v, force } }
let baseRows = {};                // 마지막으로 서버와 일치했던 내용(합치기 기준)
let wipeSeen = '';
const saveTimers = {};
const savingRows = {};
const rowSeq = {};

function setCloudBadge(state, text){
  const el = document.getElementById('cloudSyncBadge');
  if(!el) return;
  const c = state === 'live' ? ['#ecfdf5', '#047857', '#a7f3d0', '🟢 실시간 연동']
    : state === 'syncing' ? ['#eff6ff', '#1d4ed8', '#bfdbfe', '🔄 동기화 중']
    : ['#fef2f2', '#dc2626', '#fecaca', '🔴 연결 확인'];
  el.style.background = c[0];
  el.style.color = c[1];
  el.style.borderColor = c[2];
  el.textContent = text || c[3];
}

function dirtyCount(){ return Object.keys(dirtyRows).length; }

function refreshCloudBadge(){
  const n = dirtyCount();
  if(cloudFailed) setCloudBadge('offline', n ? `🔴 저장 대기 ${n}건` : '🔴 연결 오류');
  else if(n) setCloudBadge('syncing', '🔄 저장 중');
  else setCloudBadge('live');
}

/* ── 공통 도구 ── */
// 서버(jsonb)는 키 순서를 바꾸므로, 키를 정렬한 문자열로 비교한다.
function canon(v){
  if(Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if(v && typeof v === 'object'){
    return '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  }
  return JSON.stringify(v === undefined ? null : v);
}

function classOfRow(rk, prefix){
  if(!rk.startsWith(prefix)) return 0;
  const c = Number(rk.slice(prefix.length));
  return (Number.isInteger(c) && c >= 1 && c <= NUM_G3) ? c : 0;
}

function cleanMap(m){
  const out = {};
  Object.keys(m || {}).forEach(id => { if(G4_SYMBOLS.includes(m[id])) out[id] = m[id]; });
  return out;
}

// 서버 행 → 비교·합치기에 쓰는 모양
function normalizeRow(rk, d){
  if(rk === G4_ROW) return { map: cleanMap(d.map) };
  if(classOfRow(rk, 'class_done_')) return { done: !!d.done, doneAt: Number(d.doneAt) || 0 };
  const c = classOfRow(rk, 'class_');
  if(c) return { list: (Array.isArray(d.list) ? d.list : []).map((s, i) => normalizeRestoredStudent(s, c, i)) };
  return null;
}

function getLocalRow(rk){
  if(rk === G4_ROW) return { map: Object.assign({}, g4Map) };
  let c = classOfRow(rk, 'class_done_');
  if(c) return { done: !!classDone[c], doneAt: Number(classDoneAt[c]) || 0 };
  c = classOfRow(rk, 'class_');
  return { list: cloneJson(g3Data[c] || []).map((s, i) => normalizeRestoredStudent(s, c, i)) };
}

function setLocalRow(rk, v){
  if(rk === G4_ROW){ g4Map = Object.assign({}, v.map); return; }
  let c = classOfRow(rk, 'class_done_');
  if(c){ classDone[c] = v.done; classDoneAt[c] = v.doneAt; return; }
  c = classOfRow(rk, 'class_');
  g3Data[c] = cloneJson(v.list);
  ensureClassSlots(c);
}

/* ── 3자 합치기: 내가 바꾼 것만 서버 최신 자료 위에 얹는다 ── */
const SET_FIELDS = ['splitWith', 'joinWith', 'memos'];

function mergeSet(b, l, r){
  const removed = b.filter(x => !l.includes(x));
  const out = r.filter(x => !removed.includes(x));
  l.forEach(x => { if(!b.includes(x) && !out.includes(x)) out.push(x); });
  return out;
}

function mergeStudent(b, l, r){
  b = b || { name: '', gender: '남', life: 0, agg: 0, study: 0, isSpec: false, isModel: false, isParent: false, isTrans: false, num: l.num, g3Class: l.g3Class, id: l.id };
  const out = Object.assign({}, r);
  new Set([...Object.keys(b), ...Object.keys(l)]).forEach(k => {
    if(SET_FIELDS.includes(k)) out[k] = mergeSet(b[k] || [], l[k] || [], r[k] || []);
    else if(canon(l[k]) !== canon(b[k])){
      if(l[k] === undefined) delete out[k];
      else out[k] = l[k];
    }
  });
  return out;
}

function mergeStudentList(base, local, remote){
  const by = list => new Map(list.map(s => [s.id, s]));
  const B = by(base), L = by(local), R = by(remote);
  const out = [];
  remote.forEach(r => {
    if(L.has(r.id)) out.push(mergeStudent(B.get(r.id), L.get(r.id), r));
    else if(!B.has(r.id)) out.push(r);            // 다른 기기에서 새로 추가
  });
  local.forEach(l => {
    if(R.has(l.id)) return;
    const b = B.get(l.id);
    if(!b || canon(b) !== canon(l)) out.push(l);  // 내가 추가했거나 고친 학생은 지키기
  });
  // 같은 번호에 실제 학생이 있으면 빈 칸은 버린다
  const named = new Set(out.filter(s => s.name).map(s => s.num));
  const blank = new Set();
  return out.filter(s => {
    if(s.name) return true;
    if(named.has(s.num) || blank.has(s.num)) return false;
    blank.add(s.num);
    return true;
  }).sort((a, b) => (a.num || 999) - (b.num || 999));
}

function mergeRow(rk, base, local, remote){
  if(rk === G4_ROW){
    const b = (base && base.map) || {}, l = local.map, out = Object.assign({}, remote.map);
    new Set([...Object.keys(b), ...Object.keys(l)]).forEach(id => {
      if(l[id] === b[id]) return;
      if(l[id]) out[id] = l[id];
      else delete out[id];
    });
    return { map: out };
  }
  if(classOfRow(rk, 'class_done_')) return remote.doneAt > local.doneAt ? remote : local;
  return { list: mergeStudentList((base && base.list) || [], local.list, remote.list) };
}

/* ── 배정(g4Map) ↔ 보드(g4Data) ──
   보드에는 항상 1단계 명단의 학생 객체를 그대로 올린다(이름·점수 수정이 바로 반영되도록). */
function rebuildBoard(){
  G4_SYMBOLS.forEach(sym => g4Data[sym] = []);
  getAllStudents().forEach(s => { if(g4Map[s.id]) g4Data[g4Map[s.id]].push(s); });
}

function commitBoard(force = false){
  if(force) g4Map = {};
  else getAllStudents().forEach(s => { delete g4Map[s.id]; });
  G4_SYMBOLS.forEach(sym => g4Data[sym].forEach(s => { g4Map[s.id] = sym; }));
  autoSaveLocalOnly();
  markDirty(G4_ROW, force);
}

function getUnassignedStudents(){ return getAllStudents().filter(s => !g4Map[s.id]); }

function mapFromLists(lists){
  const m = {};
  G4_SYMBOLS.forEach(sym => {
    const list = lists && lists[sym];
    if(Array.isArray(list)) list.forEach(s => { if(s && s.id) m[safeId(s.id)] = sym; });
  });
  return m;
}

/* ── 기기 저장 ── */
function autoSaveLocalOnly(){
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify({ g3Data, g4Data, g4Map, classDone, classDoneAt, savedAt: Date.now() }));
  } catch(e){}
}

function saveSyncState(){
  try { localStorage.setItem(SYNC_KEY, JSON.stringify({ dirty: dirtyRows, base: baseRows, wipeSeen })); } catch(e){}
}

function autoSaveLocal(changedClass){
  autoSaveLocalOnly();
  scheduleCloudSaveClass(changedClass || curClass);
}

function loadSavedLocalData(){
  let parsed = null, sync = null;
  try { parsed = JSON.parse(localStorage.getItem(LOCAL_KEY)); } catch(e){}
  try { sync = JSON.parse(localStorage.getItem(SYNC_KEY)); } catch(e){}
  if(parsed && parsed.g3Data){
    for(let c=1; c<=NUM_G3; c++){
      const list = parsed.g3Data[c];
      g3Data[c] = (Array.isArray(list) ? list : []).map((s, i) => normalizeRestoredStudent(s, c, i));
    }
    g4Map = parsed.g4Map ? cleanMap(parsed.g4Map) : mapFromLists(parsed.g4Data);
    classDone = parsed.classDone || {};
    classDoneAt = parsed.classDoneAt || {};
  }
  dirtyRows = (sync && sync.dirty) || {};
  wipeSeen = (sync && sync.wipeSeen) || '';
  baseRows = (sync && sync.base) || {};
  if(parsed && parsed.g3Data && !sync){
    // 예전 버전에서 넘어온 기기: 지금 가진 자료를 합치기 기준으로 삼는다(이후 고친 것만 올라감)
    for(let c=1; c<=NUM_G3; c++) if(g3Data[c].length) baseRows['class_' + c] = getLocalRow('class_' + c);
    if(Object.keys(g4Map).length) baseRows[G4_ROW] = getLocalRow(G4_ROW);
  }
  for(let c=1; c<=NUM_G3; c++) ensureClassSlots(c);
  rebuildBoard();
}

function clearAllLocalData(){
  Object.keys(saveTimers).forEach(k => { clearTimeout(saveTimers[k]); delete saveTimers[k]; });
  Object.keys(rowSeq).forEach(k => rowSeq[k]++);
  dirtyRows = {}; baseRows = {}; g4Map = {}; classDone = {}; classDoneAt = {};
  for(let c=1; c<=NUM_G3; c++){ g3Data[c] = []; ensureClassSlots(c); }
  rebuildBoard();
  try { localStorage.removeItem(LOCAL_KEY); } catch(e){}
  try { localStorage.removeItem(PRESYNC_KEY); } catch(e){}
  saveSyncState();
}

/* ── 서버 통신 ── */
// '자동 로그인'을 켠 기기만 로그인 정보를 계속 보관하고, 아니면 탭을 닫을 때 사라진다.
const authStorage = {
  getItem(k){ try { return sessionStorage.getItem(k) || localStorage.getItem(k); } catch(e){ return null; } },
  setItem(k, v){
    try {
      const keep = !!getRememberedAuth();
      (keep ? localStorage : sessionStorage).setItem(k, v);
      (keep ? sessionStorage : localStorage).removeItem(k);
    } catch(e){}
  },
  removeItem(k){ try { sessionStorage.removeItem(k); localStorage.removeItem(k); } catch(e){} }
};

function getSbClient(){
  if(!sbClient && window.supabase && window.supabase.createClient){
    sbClient = window.supabase.createClient(SB_URL, SB_KEY, {
      auth: { storage: authStorage, storageKey: 'class_placement_session', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
    });
    // 로그인이 만료되거나 취소되면 다시 로그인 창을 띄운다(저장 대기 내용은 기기에 남아 있음)
    sbClient.auth.onAuthStateChange((ev) => {
      if(ev !== 'SIGNED_OUT') return;
      document.getElementById('loginGate').style.display = 'flex';
      showGateError('로그인이 끝났습니다. 비밀번호를 다시 입력해 주세요.');
    });
  }
  return sbClient;
}

async function getAuthSession(){
  const c = getSbClient();
  if(!c) return null;
  const { data } = await c.auth.getSession();
  return (data && data.session) || null;
}

async function sbFetch(query, opts = {}){
  const session = await getAuthSession();
  if(!session) throw new Error('로그인이 필요합니다');
  const res = await fetch(`${SB_URL}/rest/v1/${SB_TABLE}${query}`, Object.assign({}, opts, {
    cache: 'no-store',
    headers: Object.assign({ 'apikey': SB_KEY, 'Authorization': 'Bearer ' + session.access_token, 'Content-Type': 'application/json' }, opts.headers || {})
  }));
  if(!res.ok && res.status !== 409) throw new Error('HTTP ' + res.status);
  return res;
}

function markDirty(rk, force = false){
  const prev = dirtyRows[rk];
  dirtyRows[rk] = { v: Date.now() + '_' + Math.random().toString(36).slice(2, 8), force: force || !!(prev && prev.force) };
  saveSyncState();
  refreshCloudBadge();
  clearTimeout(saveTimers[rk]);
  saveTimers[rk] = setTimeout(() => { delete saveTimers[rk]; saveRow(rk); }, 400);
}

function scheduleCloudSaveClass(cls){ if(cls) markDirty('class_' + cls); }
function scheduleCloudSaveDone(cls){ if(cls) markDirty('class_done_' + cls); }

async function saveRow(rk){
  if(!cloudInitialLoaded || savingRows[rk] || !dirtyRows[rk]) return;
  savingRows[rk] = true;
  try {
    let saved = false;
    for(let attempt = 0; attempt < 5 && !saved; attempt++){
      if(!dirtyRows[rk]) return;
      const rows = await (await sbFetch(`?select=room_key,data&room_key=in.(${rk},${WIPE_ROW})`)).json();
      if(checkWipeMarker(rows)){ refreshViews(null); return; }
      const job = dirtyRows[rk];
      if(!job) return;
      const row = rows.find(r => r.room_key === rk);
      const snap = getLocalRow(rk);
      const remote = row && row.data ? normalizeRow(rk, row.data) : (baseRows[rk] || null);
      const merged = (job.force || !remote) ? snap : mergeRow(rk, baseRows[rk], snap, remote);
      const data = Object.assign({}, merged, { updatedAt: Date.now() });
      const cls = classOfRow(rk, 'class_');
      if(cls){ data.done = !!classDone[cls]; data.doneAt = classDoneAt[cls] || 0; }

      // 읽은 뒤 다른 기기가 먼저 저장했다면 쓰지 않고, 다시 읽어 합친다.
      let res;
      if(row){
        const at = row.data && row.data.updatedAt;
        const cond = (at === undefined || at === null) ? 'is.null' : 'eq.' + encodeURIComponent(at);
        res = await sbFetch(`?room_key=eq.${rk}&data-%3E%3EupdatedAt=${cond}&select=room_key`, {
          method: 'PATCH', headers: { 'Prefer': 'return=representation' }, body: JSON.stringify({ data })
        });
        saved = res.ok && (await res.json()).length > 0;
      } else {
        res = await sbFetch('', { method: 'POST', headers: { 'Prefer': 'return=minimal' }, body: JSON.stringify({ room_key: rk, data }) });
        saved = res.ok;
      }
      if(!saved) continue;
      cloudFailed = false;
      if(!dirtyRows[rk]) return;   // 저장하는 사이 전체 삭제됨

      rowSeq[rk] = (rowSeq[rk] || 0) + 1;
      if(canon(merged) !== canon(snap)){
        setLocalRow(rk, mergeRow(rk, snap, getLocalRow(rk), merged));
        rebuildBoard();
        autoSaveLocalOnly();
        refreshViews([rk]);
      }
      baseRows[rk] = cloneJson(merged);
      if(dirtyRows[rk].v === job.v) delete dirtyRows[rk];
      else dirtyRows[rk].force = false;   // 저장하는 사이 또 고침 → 아래에서 이어서 저장
      saveSyncState();
    }
    if(!saved) throw new Error('저장 충돌');
    cloudFailed = false;
  } catch(e){
    cloudFailed = true;   // 저장 대기 상태로 남아 3초마다 다시 시도한다
  } finally {
    savingRows[rk] = false;
    refreshCloudBadge();
    if(!cloudFailed && dirtyRows[rk] && !saveTimers[rk]) saveRow(rk);
  }
}

async function flushDirtyRows(){
  Object.keys(saveTimers).forEach(k => { clearTimeout(saveTimers[k]); delete saveTimers[k]; });
  await Promise.all(Object.keys(dirtyRows).map(saveRow));
}

function checkWipeMarker(rows){
  const m = rows.find(r => r && r.room_key === WIPE_ROW);
  const id = m && m.data && m.data.id;
  if(!id || id === wipeSeen) return false;
  wipeSeen = id;
  const had = getAllStudents().length > 0;
  clearAllLocalData();
  if(had) showToast('🗑️ 서버 자료가 완전히 삭제되어 이 기기의 자료도 지웠습니다.', 4000);
  return true;
}

function isTypingInCurrentClass(){
  if(curStep !== 1) return false;
  const ae = document.activeElement;
  return !!(ae && ae.closest && ae.closest('#rosterInputWrap, #studentCompactList') && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA'));
}

// 바뀐 행만 화면에 반영 (keys가 null이면 전부)
function refreshViews(keys){
  if(curStep === 1){
    renderG3Tabs();
    if(!keys || keys.includes('class_' + curClass) || keys.includes('class_done_' + curClass)){
      if(isTypingInCurrentClass()) needsListRender = true;
      else { needsListRender = false; syncDefaultStep1SubModeFromDone(curClass); renderStudentList(); }
    }
  } else if(curStep === 2){
    renderBoard();
    if(viewMode === '4th' && viewLayout === 'single') renderG4SingleTabs();
  }
  updateFooterStats();
}

async function loadAllFromCloud(force = false){
  if(cloudLoading) return false;
  cloudLoading = true;
  try {
    const seqAtStart = Object.assign({}, rowSeq);
    const rows = await (await sbFetch('?select=room_key,data')).json();
    if(!Array.isArray(rows)) throw new Error('응답 오류');
    const wiped = checkWipeMarker(rows);
    const byKey = {};
    rows.forEach(r => { if(r && r.room_key && r.data) byKey[r.room_key] = r.data; });

    // 예전 버전의 반별 배정 행(g4_class_가 …)은 새 배정 행이 아직 없을 때만 읽는다.
    if(!byKey[G4_ROW]){
      const lists = {};
      let found = false;
      G4_SYMBOLS.forEach(sym => { const d = byKey['g4_class_' + sym]; if(d){ found = true; lists[sym] = d.list; } });
      if(found) byKey[G4_ROW] = { map: mapFromLists(lists) };
      else if(byKey.g4_board && byKey.g4_board.g4) byKey[G4_ROW] = { map: mapFromLists(byKey.g4_board.g4) };
    }
    // 완료 체크가 명단 행에만 있던 옛 자료도 이어받는다.
    for(let c=1; c<=NUM_G3; c++){
      const d = byKey['class_' + c];
      if(d && d.done && !byKey['class_done_' + c]) byKey['class_done_' + c] = { done: true, doneAt: d.doneAt };
    }

    const changed = [];
    Object.keys(byKey).forEach(rk => {
      const remote = normalizeRow(rk, byKey[rk]);
      if(!remote) return;
      if(dirtyRows[rk] || savingRows[rk] || (rowSeq[rk] || 0) !== (seqAtStart[rk] || 0)) return;  // 저장할 때 합쳐진다
      if(baseRows[rk] && canon(remote) === canon(baseRows[rk])) return;
      if(!force && rk === 'class_' + curClass && isTypingInCurrentClass()) return;
      setLocalRow(rk, remote);
      baseRows[rk] = remote;
      changed.push(rk);
    });
    cloudInitialLoaded = true;
    cloudFailed = false;
    if(changed.length || wiped){
      rebuildBoard();
      autoSaveLocalOnly();
      saveSyncState();
      refreshViews(wiped ? null : changed);
    } else if(needsListRender && !isTypingInCurrentClass()){
      refreshViews(null);
    }
    refreshCloudBadge();
    return true;
  } catch(e){
    cloudFailed = true;
    refreshCloudBadge();
    return false;
  } finally {
    cloudLoading = false;
  }
}

async function syncNow(force = false){
  if(await loadAllFromCloud(force)) await flushDirtyRows();
}

async function initCloudSync(){
  await syncNow(true);
  if(cloudPollTimer) return;
  try {
    let t = null;
    sbChannel = getSbClient()
      .channel('class_placement_realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: SB_TABLE }, () => {
        clearTimeout(t);
        t = setTimeout(() => loadAllFromCloud(), 300);
      })
      .subscribe();
  } catch(e){}

  // 학교 Wi-Fi 등에서 실시간 연결이 끊겨도 3초마다 받아오고, 저장 대기 중인 것도 다시 보낸다.
  cloudPollTimer = setInterval(async () => {
    if(document.visibilityState !== 'visible') return;
    if(await loadAllFromCloud()) Object.keys(dirtyRows).forEach(rk => { if(!saveTimers[rk]) saveRow(rk); });
  }, 3000);
  // 오프라인 → 온라인으로 돌아오면 바로 다시 동기화하고 대기 중인 변경을 저장한다.
  window.addEventListener('online', () => { syncNow(); });
  document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'hidden') flushDirtyRows(); });
  window.addEventListener('beforeunload', (e) => {
    if(cloudFailed && dirtyCount()){ e.preventDefault(); e.returnValue = ''; }
  });
}

function confirmDeleteAllCloudData(){
  showConfirm(
    '⚠️ 정말로 서버(클라우드)에 저장된 <b>모든 반 명단과 반편성 데이터</b>를 완전히 삭제할까요?<br><span style="font-size:12px;color:#dc2626;">삭제 전 반드시 [엑셀 다운로드]를 완료해 주세요! 함께 쓰는 다른 기기의 자료도 다음 접속 때 지워지며, 되돌릴 수 없습니다.</span>',
    async () => {
      setCloudBadge('syncing', '🔄 삭제 중');
      try {
        const id = Date.now() + '_' + Math.random().toString(36).slice(2, 8);
        // 삭제 표시를 먼저 남겨, 다른 기기가 옛 자료를 다시 올리지 못하게 한다.
        await sbFetch('', { method: 'POST', headers: { 'Prefer': 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ room_key: WIPE_ROW, data: { id } }) });
        await sbFetch(`?room_key=neq.${WIPE_ROW}`, { method: 'DELETE' });
        const left = await (await sbFetch(`?select=room_key&room_key=neq.${WIPE_ROW}`)).json();
        if(left.length) throw new Error('남은 자료 있음');
        wipeSeen = id;
        clearAllLocalData();
        renderG3Tabs();
        renderStudentList();
        renderBoard();
        updateFooterStats();
        setCloudBadge('live', '🟢 초기화 완료');
        showToast('✅ 서버와 이 기기의 모든 반편성 데이터가 완전히 삭제되었습니다.', 3500);
      } catch(e){
        setCloudBadge('offline', '🔴 삭제 실패');
        showToast('❌ 서버 삭제 중 오류가 발생했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.', 3500);
      }
    }
  );
}

/* ══ 3. 반 탭 렌더링 & 1~25번 출석부 슬롯 보장 ══ */
let step1SubMode = 'roster'; // 'roster' or 'evaluate'
// 하위 탭(1. 명단 입력 / 2. 특성 평가) 자동 선택 상태
let step1SubModeUserPicked = false; // 사용자가 직접 하위 탭·출석부 수정을 누른 뒤에는 동기화로 강제 전환하지 않는다
let step1SubModeAutoClass = null;   // 기본 하위 탭을 자동 적용한 반 번호

function defaultStep1SubModeForClass(cls){
  return classDone[cls] ? 'evaluate' : 'roster';
}

// 최초 로그인·새로고침·반 전환처럼 반에 새로 들어올 때:
// 입력 완료(✅)된 반이면 '2. 특성 평가'부터, 아직 안 된 반이면 '1. 명단 입력'부터 연다.
function applyDefaultStep1SubMode(cls){
  step1SubMode = defaultStep1SubModeForClass(cls);
  step1SubModeUserPicked = false;
  step1SubModeAutoClass = cls;
}

// 원격 동기화로 완료 체크가 바뀌었을 때: 사용자가 직접 탭을 고르지 않았을 때만 기본 탭을 따라간다.
function syncDefaultStep1SubModeFromDone(cls){
  if(cls !== curClass) return false;
  if(step1SubModeUserPicked) return false;
  if(step1SubModeAutoClass !== cls) return false;
  const want = defaultStep1SubModeForClass(cls);
  if(step1SubMode === want) return false;
  step1SubMode = want;
  return true;
}

function setStep1SubMode(mode){
  step1SubMode = mode;
  step1SubModeUserPicked = true;   // 수동 선택: 이후 동기화로 강제 전환하지 않는다
  // ※ 완료 체크(classDone)는 여기서 절대 건드리지 않는다. (완료 해제는 '수정하기' 버튼으로만)
  renderStudentList();
}

function ensureClassSlots(c){
  if(!g3Data[c]) g3Data[c] = [];
  for(let i = 1; i <= 25; i++){
    if(!g3Data[c].some(s => s.num === i)){
      // 어느 기기에서 만들어도 같은 빈 칸이면 같은 id를 쓴다(합칠 때 겹치지 않게)
      let id = 's_' + c + '_n_' + i;
      while(g3Data[c].some(s => s.id === id)) id += 'x';
      g3Data[c].push({
        id, num: i, name: '', gender: '남', g3Class: c,
        life: 0, agg: 0, study: 0, isSpec: false, isModel: false, isParent: false, isTrans: false,
        splitWith: [], joinWith: [], memos: []
      });
    }
  }
  g3Data[c].sort((a,b) => (a.num || 999) - (b.num || 999));
}

let classDone = {};
// 반별 '입력 완료' 변경 시각(ms). 완료 상태는 전용 클라우드 행(class_done_N)과 이 시각으로 관리해
// 명단 저장·다른 반 편집·동기화·3초 폴링이 완료 체크를 풀지 못하게 한다.
let classDoneAt = {};
let myHomeroomClass = 1;

// '입력 완료' 상태를 바꾸는 유일한 통로: 사용자가 '입력 완료'·'수정하기' 버튼을 직접 눌렀을 때만 호출한다.
function setClassDoneState(cls, done){
  if(!cls) return;
  classDone[cls] = !!done;
  classDoneAt[cls] = Date.now();
  autoSaveLocalOnly();
  scheduleCloudSaveDone(cls);
  scheduleCloudSaveClass(cls);
}

function toggleCurrentClassDone(){
  if(myHomeroomClass && curClass !== myHomeroomClass){
    const action = classDone[curClass] ? '수정 모드로 전환' : '입력 완료로 설정';
    showConfirm(`⚠️ 현재 선생님은 [${myHomeroomClass}반] 담당입니다.<br>정말 다른 반인 <b>[${curClass}반]</b>을 ${action}하시겠습니까?`, () => {
      doToggleCurrentClassDone();
    });
    return;
  }
  doToggleCurrentClassDone();
}

function doToggleCurrentClassDone(){
  if(step1SubMode === 'roster'){
    // 명단을 다 적은 뒤 특성 평가로 넘어가는 버튼: 완료 체크는 그대로 둔다.
    step1SubMode = 'evaluate';
    step1SubModeUserPicked = true;
    step1SubModeAutoClass = curClass;
    renderG3Tabs();
    renderStudentList();
    showToast(`${curClass}반 특성 평가 화면으로 이동했습니다.`);
    return;
  }
  // '입력 완료' ↔ '수정하기' 토글: 사용자가 이 버튼을 직접 눌렀을 때만 완료 체크가 바뀐다.
  step1SubModeUserPicked = true;
  step1SubModeAutoClass = curClass;
  setClassDoneState(curClass, !classDone[curClass]);
  renderG3Tabs();
  renderStudentList();
  if(classDone[curClass]){
    showToast(`${curClass}반 입력 완료! 입력된 학생만 깔끔하게 표시합니다.`);
  } else {
    showToast(`${curClass}반 수정 모드로 전환했습니다.`);
  }
}

let lastScrolledG3TabClass = null;
let g3AutoScrollUntil = 0;   // 반이 바뀐 직후 잠시(스무스 스크롤 중) 재렌더가 와도 가운데 정렬을 다시 맞춘다
function renderG3Tabs(){
  const wrap = document.getElementById('g3Tabs');
  if(!wrap) return;
  const prevScrollLeft = wrap.scrollLeft;
  // 실제로 보이는 반이 바뀔 때만 자동 스크롤한다(3초 폴링·실시간 동기화 재렌더로는 안 튕기게).
  const classChanged = (curClass !== lastScrolledG3TabClass);
  const keepCentering = classChanged || (Date.now() < g3AutoScrollUntil);
  wrap.innerHTML = '';
  for(let i=1; i<=NUM_G3; i++){
    const list = (g3Data[i] || []).filter(s => s.name && s.name.trim().length > 0);
    const m = list.filter(s => s.gender === '남' && !s.isTrans).length;
    const f = list.filter(s => s.gender === '여' && !s.isTrans).length;
    const isDone = !!classDone[i];
    const tab = document.createElement('div');
    tab.className = 'c-tab' + (i === curClass ? ' active' : '');
    tab.setAttribute('data-class', String(i));
    tab.onclick = () => {
      curClass = i;
      applyDefaultStep1SubMode(curClass);   // 완료(✅)된 반이면 '2. 특성 평가'부터, 미완료 반이면 '1. 명단 입력'부터
      renderG3Tabs();
      renderStudentList();
    };
    tab.innerHTML = `<span>${i}반${isDone ? ' ✅' : ''}</span><span class="cnt">${list.length}명 (남${m}·여${f})</span>`;
    wrap.appendChild(tab);
  }
  if(keepCentering){
    lastScrolledG3TabClass = curClass;
    g3AutoScrollUntil = Date.now() + 900;
    requestAnimationFrame(() => scrollActiveClassTabIntoView(wrap));
  } else {
    // 같은 반을 다시 그릴 때는 보던 가로 스크롤 위치를 그대로 유지
    wrap.scrollLeft = prevScrollLeft;
  }
}

/* 활성(.active) 반 탭을 가로 탭 바의 가운데로 자동 스크롤 (상단 공통) */
function scrollActiveClassTabIntoView(wrap){
  if(!wrap) return;
  const active = wrap.querySelector('.c-tab.active');
  if(!active) return;
  try {
    const wr = wrap.getBoundingClientRect();
    const ar = active.getBoundingClientRect();
    if(ar.width <= 0 || wr.width <= 0) return;
    const vh = window.innerHeight || document.documentElement.clientHeight;
    // 탭 바가 화면 세로 안에 보이면 표준 API로 가운데 정렬
    if(wr.top >= 0 && wr.bottom <= vh && typeof active.scrollIntoView === 'function'){
      active.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
      return;
    }
    // 화면 밖으로 내려간 상태(스와이프 도중 등)에서는 탭 바만 가로로 움직여 페이지가 위로 튀지 않게 한다.
    const delta = (ar.left + ar.width / 2) - (wr.left + wr.width / 2);
    const maxLeft = Math.max(0, wrap.scrollWidth - wrap.clientWidth);
    const target = Math.max(0, Math.min(wrap.scrollLeft + delta, maxLeft));
    if(typeof wrap.scrollTo === 'function') wrap.scrollTo({ left: target, behavior: 'smooth' });
    else wrap.scrollLeft = target;
  } catch(e){}
}

function updateG3TabSummary(c){
  const tab = document.querySelector(`.c-tab[data-class="${c}"]`);
  if(!tab) return;
  const list = (g3Data[c] || []).filter(s => s.name && s.name.trim().length > 0);
  const m = list.filter(s => s.gender === '남' && !s.isTrans).length;
  const f = list.filter(s => s.gender === '여' && !s.isTrans).length;
  const isDone = !!classDone[c];
  tab.innerHTML = `<span>${c}반${isDone ? ' ✅' : ''}</span><span class="cnt">${list.length}명 (남${m}·여${f})</span>`;
}

