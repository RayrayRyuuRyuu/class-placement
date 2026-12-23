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


/* ══ 로컬 스토리지 + Supabase 실시간 클라우드 동기화 ══ */
const SB_URL = 'https://qnvtnbeoqnbykwmqlasp.supabase.co';
const SB_KEY = 'sb_publishable_g6ueqIKFG3WiRBcqoHUvYg_YDoqb9tQ';
const SB_TABLE = 'class_placement_state';

let sbClient = null;
let sbChannel = null;
let cloudSyncInited = false;
let cloudPollTimer = null;
// 첫 서버 동기화(loadAllFromCloud) 응답이 끝나기 전에는 클라우드로 저장하지 않는다.
// 로그인 직후 기기에 남아 있던 옛 자료가 서버의 최신 자료를 덮어쓰는 사고를 막는다.
let cloudInitialLoaded = false;
const pendingClassTimers = {};
const pendingG4Timers = {};
const lastLocalWriteAt = {};
let hasPerClassG4Cloud = false;

function setCloudBadge(state, text){
  const el = document.getElementById('cloudSyncBadge');
  if(!el) return;
  if(state === 'live'){
    el.style.background = '#ecfdf5';
    el.style.color = '#047857';
    el.style.borderColor = '#a7f3d0';
    el.textContent = text || '🟢 실시간 연동';
  } else if(state === 'syncing'){
    el.style.background = '#eff6ff';
    el.style.color = '#1d4ed8';
    el.style.borderColor = '#bfdbfe';
    el.textContent = text || '🔄 동기화 중';
  } else {
    el.style.background = '#fef2f2';
    el.style.color = '#dc2626';
    el.style.borderColor = '#fecaca';
    el.textContent = text || '🔴 연결 확인';
  }
}

function autoSaveLocalOnly(){
  try {
    const payload = {
      g3Data: g3Data,
      g4Data: g4Data,
      classDone: classDone,
      classDoneAt: classDoneAt,
      savedAt: Date.now()
    };
    localStorage.setItem('class_placement_db_v1', JSON.stringify(payload));
  } catch(e){}
}

function autoSaveLocal(changedClass){
  autoSaveLocalOnly();
  scheduleCloudSaveClass(changedClass || curClass);
}

async function sbUpsertRow(roomKey, dataObj){
  lastLocalWriteAt[roomKey] = Date.now();
  setCloudBadge('syncing', '🔄 저장 중');
  try {
    const res = await fetch(`${SB_URL}/rest/v1/${SB_TABLE}`, {
      method: 'POST',
      headers: {
        'apikey': SB_KEY,
        'Content-Type': 'application/json',
        'Prefer': 'resolution=merge-duplicates,return=minimal'
      },
      body: JSON.stringify({ room_key: roomKey, data: dataObj })
    });
    if(res.ok){
      lastLocalWriteAt[roomKey] = Date.now();
      setCloudBadge('live', '🟢 실시간 연동');
    } else {
      setCloudBadge('offline', '🔴 저장 오류');
    }
  } catch(e){
    setCloudBadge('offline', '🔴 오프라인');
  }
}

function scheduleCloudSaveClass(cls){
  if(!cls) return;
  if(!cloudInitialLoaded) return;   // 서버 최신 자료를 받기 전에는 업로드 금지
  if(pendingClassTimers[cls]) clearTimeout(pendingClassTimers[cls]);
  pendingClassTimers[cls] = setTimeout(() => {
    delete pendingClassTimers[cls];
    const rk = 'class_' + cls;
    const payload = {
      list: g3Data[cls] || [],
      done: !!classDone[cls],
      doneAt: classDoneAt[cls] || 0,
      updatedAt: Date.now()
    };
    sbUpsertRow(rk, payload);
  }, 400);
}

// 완료 체크 전용 행(class_done_N): 명단 저장(class_N)과 분리해 두어
// 다른 기기의 목록 저장·다른 반 수정·동시 편집이 '입력 완료(✅)' 상태를 덮어쓰지 못하게 한다.
function scheduleCloudSaveDone(cls){
  if(!cls) return;
  if(!cloudInitialLoaded) return;
  if(pendingDoneTimers[cls]) clearTimeout(pendingDoneTimers[cls]);
  pendingDoneTimers[cls] = setTimeout(() => {
    delete pendingDoneTimers[cls];
    const rk = 'class_done_' + cls;
    sbUpsertRow(rk, { done: !!classDone[cls], doneAt: classDoneAt[cls] || Date.now() });
  }, 120);
}

function scheduleCloudSaveG4(syms){
  if(!cloudInitialLoaded) return;   // 서버 최신 자료를 받기 전에는 업로드 금지
  const targets = (Array.isArray(syms) && syms.length > 0) ? syms : G4_SYMBOLS;
  targets.forEach(sym => {
    if(!G4_SYMBOLS.includes(sym)) return;
    if(pendingG4Timers[sym]) clearTimeout(pendingG4Timers[sym]);
    pendingG4Timers[sym] = setTimeout(() => {
      delete pendingG4Timers[sym];
      const rk = 'g4_class_' + sym;
      sbUpsertRow(rk, { list: g4Data[sym] || [], updatedAt: Date.now() });
    }, 220);
  });
}

function isTypingInCurrentClass(cls){
  if(curStep !== 1 || curClass !== cls) return false;
  const ae = document.activeElement;
  return !!(ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA'));
}

function applyCloudRow(row, silent = true, force = false){
  if(!row || !row.room_key) return false;
  const rk = row.room_key;
  const d = row.data;
  if(!d) return false;
  if(Date.now() - (lastLocalWriteAt[rk] || 0) < 2500) return false;

  if(rk.startsWith('class_done_')){
    // 완료 체크 전용 행(class_done_N): 이 반의 '입력 완료' 상태는 이 행으로만 결정된다.
    const c = parseInt(rk.replace('class_done_', ''), 10);
    if(!c || c < 1 || c > NUM_G3) return false;
    if(pendingDoneTimers[c]) return false;
    hasClassDoneRow[c] = true;

    const remoteDone = !!d.done;
    const remoteAt = Number(d.doneAt) || 0;
    const localAt = Number(classDoneAt[c]) || 0;
    if(remoteAt && localAt && remoteAt < localAt) return false;   // 내 기기의 완료 변경이 더 최신
    const doneChanged = (remoteDone !== !!classDone[c]);
    if(!doneChanged && remoteAt <= localAt) return false;

    classDone[c] = remoteDone;
    if(remoteAt > localAt) classDoneAt[c] = remoteAt;
    autoSaveLocalOnly();
    if(curStep === 1){
      renderG3Tabs();
      if(curClass === c){
        syncDefaultStep1SubModeFromDone(c);
        renderStudentList();
      }
    } else if(curStep === 2){
      updateSummaryBar();
    }
    return true;
  } else if(rk.startsWith('class_')){
    const c = parseInt(rk.replace('class_', ''), 10);
    if(!c || c < 1 || c > NUM_G3) return false;
    if(pendingClassTimers[c]) return false;
    if(!force && isTypingInCurrentClass(c)) return false;

    const remoteList = Array.isArray(d.list) ? d.list : [];
    const listChanged = JSON.stringify(remoteList) !== JSON.stringify(g3Data[c] || []);

    // 완료 체크: 전용 행(class_done_N)이 이미 있으면 목록 행(class_N)의 done 플래그는 완료 상태를 바꾸지 못한다.
    // (옛 버전 기기가 보낸 목록 저장이 완료 체크를 풀던 문제 방지)
    let doneChanged = false;
    if(!hasClassDoneRow[c] && !pendingDoneTimers[c]){
      const remoteDone = !!d.done;
      const remoteDoneAt = Number(d.doneAt) || 0;
      const localDoneAt = Number(classDoneAt[c]) || 0;
      if(!(remoteDoneAt && localDoneAt && remoteDoneAt < localDoneAt)){
        doneChanged = (remoteDone !== !!classDone[c]);
        classDone[c] = remoteDone;
        if(remoteDoneAt > localDoneAt) classDoneAt[c] = remoteDoneAt;
      }
    }
    if(!listChanged && !doneChanged) return false;

    g3Data[c] = remoteList;
    ensureClassSlots(c);
    autoSaveLocalOnly();
    if(curStep === 1){
      renderG3Tabs();
      if(curClass === c){
        syncDefaultStep1SubModeFromDone(c);
        renderStudentList();
      }
    } else if(curStep === 2){
      updateSummaryBar();
    }
    return true;
  } else if(rk.startsWith('g4_class_')){
    const sym = rk.replace('g4_class_', '');
    if(!G4_SYMBOLS.includes(sym)) return false;
    hasPerClassG4Cloud = true;
    if(pendingG4Timers[sym]) return false;

    const remoteList = Array.isArray(d.list) ? d.list : [];
    if(JSON.stringify(remoteList) === JSON.stringify(g4Data[sym] || [])) return false;

    g4Data[sym] = remoteList;
    autoSaveLocalOnly();
    if(curStep === 2){
      renderBoard();
      updateSummaryBar();
      if(!silent) showToast(`🔄 ${sym}반 배정 변경사항이 반영되었습니다.`, 1600);
    }
    return true;
  } else if(rk === 'g4_board' && d.g4){
    if(hasPerClassG4Cloud) return false;
    const anyPending = G4_SYMBOLS.some(s => !!pendingG4Timers[s]);
    if(anyPending) return false;

    const remoteJson = JSON.stringify(d.g4);
    const localJson = JSON.stringify(g4Data);
    if(remoteJson === localJson) return false;

    g4Data = d.g4;
    G4_SYMBOLS.forEach(sym => { if(!Array.isArray(g4Data[sym])) g4Data[sym] = []; });
    autoSaveLocalOnly();
    if(curStep === 2){
      renderBoard();
      updateSummaryBar();
      if(!silent) showToast('🔄 다른 선생님의 배정 변경사항이 반영되었습니다.', 1800);
    }
    return true;
  }
  return false;
}

async function loadAllFromCloud(silent = true, force = false){
  try {
    const res = await fetch(`${SB_URL}/rest/v1/${SB_TABLE}?select=room_key,data`, {
      headers: { 'apikey': SB_KEY }
    });
    if(!res.ok){
      setCloudBadge('offline', '🔴 연결 오류');
      return false;
    }
    const rows = await res.json();
    let changed = false;
    if(Array.isArray(rows)){
      if(rows.some(r => r && r.room_key && r.room_key.startsWith('g4_class_'))){
        hasPerClassG4Cloud = true;
      }
      // 완료 전용 행(class_done_N)이 있는 반을 먼저 표시해, 목록 행(class_N)의 옛 done 값이 완료 상태를 흔들지 않게 한다.
      rows.forEach(r => {
        const rk = r && r.room_key;
        if(rk && rk.startsWith('class_done_')){
          const c = parseInt(rk.replace('class_done_', ''), 10);
          if(c >= 1 && c <= NUM_G3) hasClassDoneRow[c] = true;
        }
      });
      rows.forEach(r => {
        if(applyCloudRow(r, silent, force)) changed = true;
      });
      // 기존에 class_N.done=true 로만 저장돼 있던 완료 체크를 전용 행(class_done_N)으로 한 번 옮겨 둔다.
      if(force && typeof sbUpsertRow === 'function'){
        rows.forEach(r => {
          const rk = r && r.room_key;
          if(!rk || rk.startsWith('class_done_') || !rk.startsWith('class_')) return;
          const c = parseInt(rk.replace('class_', ''), 10);
          if(!(c >= 1 && c <= NUM_G3)) return;
          if(hasClassDoneRow[c] || pendingDoneTimers[c]) return;
          const dd = r.data || {};
          if(dd.done){
            hasClassDoneRow[c] = true;
            if(!classDoneAt[c]) classDoneAt[c] = Number(dd.doneAt) || Date.now();
            sbUpsertRow('class_done_' + c, { done: true, doneAt: classDoneAt[c] });
          }
        });
      }
    }
    setCloudBadge('live', '🟢 실시간 연동');
    if(changed){
      updateFooterStats();
    }
    return true;
  } catch(e){
    setCloudBadge('offline', '🔴 오프라인');
    return false;
  }
}

async function initCloudSync(){
  // 1) 서버 최신 자료를 먼저 받아 화면에 반영한 뒤에야 저장이 허용된다.
  //    첫 동기화는 강제 적용(force): 기기에 남은 옛 자료가 입력 중이라는 이유로 살아남지 않게 한다.
  try { await loadAllFromCloud(true, true); } catch(e){}
  cloudInitialLoaded = true;
  if(cloudSyncInited) return;
  cloudSyncInited = true;

  try {
    if(window.supabase && window.supabase.createClient){
      sbClient = window.supabase.createClient(SB_URL, SB_KEY);
      sbChannel = sbClient
        .channel('class_placement_realtime')
        .on('postgres_changes', { event: '*', schema: 'public', table: SB_TABLE }, (payload) => {
          if(payload.eventType === 'DELETE'){
            const oldKey = payload.old && payload.old.room_key;
            if(oldKey && Date.now() - (lastLocalWriteAt[oldKey] || 0) > 2500){
              if(oldKey.startsWith('class_done_')){
                const c = parseInt(oldKey.replace('class_done_', ''), 10);
                if(c >= 1 && c <= NUM_G3){
                  hasClassDoneRow[c] = false;
                  classDone[c] = false;
                  classDoneAt[c] = 0;
                  autoSaveLocalOnly();
                  if(curStep === 1){ renderG3Tabs(); if(curClass === c){ syncDefaultStep1SubModeFromDone(c); renderStudentList(); } }
                }
              } else if(oldKey.startsWith('class_')){
                const c = parseInt(oldKey.replace('class_', ''), 10);
                if(c >= 1 && c <= NUM_G3){
                  g3Data[c] = [];
                  if(!hasClassDoneRow[c]) classDone[c] = false;
                  ensureClassSlots(c);
                  autoSaveLocalOnly();
                  if(curStep === 1){ renderG3Tabs(); if(curClass === c){ syncDefaultStep1SubModeFromDone(c); renderStudentList(); } }
                }
              } else if(oldKey.startsWith('g4_class_')){
                const sym = oldKey.replace('g4_class_', '');
                if(G4_SYMBOLS.includes(sym)){
                  g4Data[sym] = [];
                  autoSaveLocalOnly();
                  if(curStep === 2){ renderBoard(); updateSummaryBar(); }
                }
              } else if(oldKey === 'g4_board'){
                if(!hasPerClassG4Cloud){
                  G4_SYMBOLS.forEach(s => g4Data[s] = []);
                  autoSaveLocalOnly();
                  if(curStep === 2){ renderBoard(); updateSummaryBar(); }
                }
              }
            }
          } else if(payload.new){
            applyCloudRow(payload.new, false);
          }
        })
        .subscribe((status) => {
          if(status === 'SUBSCRIBED'){
            setCloudBadge('live', '🟢 실시간 연동');
          } else if(status === 'CHANNEL_ERROR' || status === 'TIMED_OUT'){
            setCloudBadge('syncing', '🔄 재연결 중');
          }
        });
    }
  } catch(e){}

  // 학교 Wi-Fi 등에서 WebSocket이 끊겨도 3초마다 자동 동기화
  cloudPollTimer = setInterval(async () => {
    if(document.visibilityState === 'visible'){
      const loadedOk = await loadAllFromCloud(false);
      if(loadedOk) cloudInitialLoaded = true;
    }
  }, 3000);
}

function confirmDeleteAllCloudData(){
  showConfirm(
    '⚠️ 정말로 서버(클라우드)에 저장된 <b>모든 반 명단과 반편성 데이터</b>를 완전히 삭제할까요?<br><span style="font-size:12px;color:#dc2626;">삭제 전 반드시 [엑셀 다운로드]를 완료해 주세요! 이 작업은 되돌릴 수 없습니다.</span>',
    async () => {
      setCloudBadge('syncing', '🔄 삭제 중');
      try {
        const res = await fetch(`${SB_URL}/rest/v1/${SB_TABLE}?room_key=neq.__none__`, {
          method: 'DELETE',
          headers: { 'apikey': SB_KEY }
        });
        if(!res.ok) throw new Error('HTTP ' + res.status);
        lastLocalWriteAt['g4_board'] = Date.now();
        G4_SYMBOLS.forEach(sym => { lastLocalWriteAt['g4_class_' + sym] = Date.now(); });
        hasPerClassG4Cloud = false;
        for(let i=1; i<=NUM_G3; i++){
          lastLocalWriteAt['class_' + i] = Date.now();
          g3Data[i] = [];
          classDone[i] = false;
          classDoneAt[i] = 0;
          hasClassDoneRow[i] = false;
          ensureClassSlots(i);
        }
        G4_SYMBOLS.forEach(s => g4Data[s] = []);
        try { localStorage.removeItem('class_placement_db_v1'); } catch(e){}
        renderG3Tabs();
        renderStudentList();
        renderBoard();
        updateFooterStats();
        setCloudBadge('live', '🟢 초기화 완료');
        showToast('✅ 서버와 기기의 모든 반편성 데이터가 완전히 삭제되었습니다.', 3500);
      } catch(e){
        setCloudBadge('offline', '🔴 삭제 실패');
        showToast('❌ 서버 삭제 중 오류가 발생했습니다. 인터넷 연결을 확인해 주세요.', 3500);
      }
    }
  );
}

function loadSavedLocalData(){
  try {
    const raw = localStorage.getItem('class_placement_db_v1');
    if(raw){
      const parsed = JSON.parse(raw);
      if(parsed && parsed.g3Data){
        g3Data = parsed.g3Data;
        if(parsed.g4Data) g4Data = parsed.g4Data;
        if(parsed.classDone) classDone = parsed.classDone;
        if(parsed.classDoneAt) classDoneAt = parsed.classDoneAt;
      }
    }
  } catch(e){}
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
  autoSaveLocal(curClass);
}

function ensureClassSlots(c){
  if(!g3Data[c]) g3Data[c] = [];
  for(let i = 1; i <= 25; i++){
    if(!g3Data[c].some(s => s.num === i)){
      const id = 's_' + c + '_n_' + i + '_' + Math.random().toString(36).slice(2, 6);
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
let hasClassDoneRow = {};   // 클라우드에 class_done_N 행이 있는 반(있으면 class_N.done 플래그는 완료 상태를 바꾸지 못함)
const pendingDoneTimers = {};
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

