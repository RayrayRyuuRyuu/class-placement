/* ══ 16. 유틸 & 모달 ══ */
let confirmCallback = null;
function showConfirm(msg, onOk){
  document.getElementById('confirmMsg').innerHTML = msg;
  confirmCallback = onOk;
  document.getElementById('confirmModal').style.display = 'flex';
}
function closeConfirm(ok){
  document.getElementById('confirmModal').style.display = 'none';
  const cb = confirmCallback;
  confirmCallback = null;
  if(ok && cb) cb();
}

let toastTimer = null;
function showToast(msg, duration = 3000){
  const box = document.getElementById('toastBox');
  box.innerHTML = esc(msg).replace(/\n/g, '<br>');
  box.style.display = 'block';
  box.style.opacity = '1';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    box.style.opacity = '0';
    setTimeout(() => box.style.display = 'none', 200);
  }, duration);
}

function safeId(id){ return String(id).replace(/[^\w-]/g, '_'); }

function esc(s){
  return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}


/* ══ 16-B. 중간 자료 백업(.json) 내려받기 · 불러오기(복원) ══ */
const BK_APP = 'class-placement';
const BK_FORMAT = 'backup';
const BK_VERSION = 1;
let pendingRestore = null;   // { obj, filename }

function bkPad(n){ return String(n).padStart(2, '0'); }

function backupStamp(d){
  const t = d || new Date();
  return `${t.getFullYear()}-${bkPad(t.getMonth()+1)}-${bkPad(t.getDate())}_${bkPad(t.getHours())}${bkPad(t.getMinutes())}`;
}

function formatBackupTime(v){
  let t = Number(v);
  if(!t || isNaN(t)) t = Date.parse(v);
  if(!t || isNaN(t)) return '알 수 없음';
  const d = new Date(t);
  const ampm = d.getHours() < 12 ? '오전' : '오후';
  let h = d.getHours() % 12;
  if(h === 0) h = 12;
  return `${d.getFullYear()}-${bkPad(d.getMonth()+1)}-${bkPad(d.getDate())} ${ampm} ${h}:${bkPad(d.getMinutes())}`;
}

function namedStudentsOf(cls){
  return (g3Data[cls] || []).filter(s => s && s.name && String(s.name).trim().length > 0);
}

function backupGenderCount(list){
  const active = list.filter(s => !s.isTrans);
  return {
    male: active.filter(s => s.gender === '남').length,
    female: active.filter(s => s.gender === '여').length
  };
}

function studentHasEval(s){
  return !!(
    Number(s.baseScore) > 0 || Number(s.life) > 0 || Number(s.agg) > 0 || Number(s.study) > 0 ||
    s.isSpec || s.isModel || s.isParent || s.isTrans ||
    (Array.isArray(s.memos) && s.memos.length > 0) ||
    (Array.isArray(s.splitWith) && s.splitWith.length > 0) ||
    (Array.isArray(s.joinWith) && s.joinWith.length > 0)
  );
}

function cloneJson(v){ return JSON.parse(JSON.stringify(v)); }

/* ── 동기화 전 '이 기기에 남아 있던 자료' 보관함 ────────────────────────
   다른 기기의 자료가 서버에 먼저 올라가 있으면 로그인 직후 화면이 서버 자료로 바뀐다.
   그때 이 기기에 있던 자료가 그대로 사라지지 않도록, 동기화 전 사본을 따로 보관한다. */
const PRESYNC_KEY = 'class_placement_db_v1_presync';

function countNamedInPayload(payload){
  let n = 0;
  if(payload && payload.g3Data){
    for(let c=1; c<=NUM_G3; c++){
      const list = payload.g3Data[c] || payload.g3Data[String(c)] || [];
      if(Array.isArray(list)) n += list.filter(s => s && s.name && String(s.name).trim()).length;
    }
  }
  return n;
}

function snapshotLocalBeforeSync(){
  try {
    const raw = localStorage.getItem('class_placement_db_v1');
    if(!raw) return;
    const parsed = JSON.parse(raw);
    const n = countNamedInPayload(parsed);
    if(n <= 0) return;
    let prevCount = 0;
    try {
      const prevRaw = localStorage.getItem(PRESYNC_KEY);
      if(prevRaw) prevCount = countNamedInPayload(JSON.parse(prevRaw).payload);
    } catch(e){}
    if(n < prevCount) return;   // 이미 더 많은 자료를 보관 중이면 그대로 둔다
    localStorage.setItem(PRESYNC_KEY, JSON.stringify({ savedAtMs: Date.now(), students: n, payload: parsed }));
  } catch(e){}
}

function getPreSyncSnapshot(){
  try {
    const raw = localStorage.getItem(PRESYNC_KEY);
    if(!raw) return null;
    const obj = JSON.parse(raw);
    if(!obj || !obj.payload) return null;
    const n = countNamedInPayload(obj.payload);
    if(n <= 0) return null;
    return { savedAtMs: Number(obj.savedAtMs) || 0, students: n, payload: obj.payload };
  } catch(e){ return null; }
}

function buildAllBackupFromPayload(payload){
  const g3 = {}, done = {}, g4 = {};
  let total = 0, male = 0, female = 0, evaluated = 0, withStudents = 0;
  for(let c=1; c<=NUM_G3; c++){
    const src = (payload.g3Data && (payload.g3Data[c] || payload.g3Data[String(c)])) || [];
    const list = (Array.isArray(src) ? src : [])
      .filter(s => s && s.name && String(s.name).trim())
      .map(s => cloneJson(s));
    g3[c] = list;
    if(list.length) withStudents++;
    total += list.length;
    const g = backupGenderCount(list);
    male += g.male;
    female += g.female;
    evaluated += list.filter(studentHasEval).length;
    done[c] = !!(payload.classDone && payload.classDone[c]);
  }
  G4_SYMBOLS.forEach(sym => {
    const src = (payload.g4Data && payload.g4Data[sym]) || [];
    g4[sym] = (Array.isArray(src) ? src : [])
      .filter(s => s && s.name && String(s.name).trim())
      .map(s => cloneJson(s));
  });
  const assigned = Object.keys(g4).reduce((a, k) => a + g4[k].length, 0);
  return {
    app: BK_APP, format: BK_FORMAT, version: BK_VERSION,
    kind: 'all', classLabel: '이 기기에 남아 있던 자료',
    savedAt: new Date().toISOString(), savedAtMs: Date.now(),
    note: '이 기기(브라우저)에 남아 있던 동기화 전 사본입니다. 복원하려면 [📂 백업 불러오기]에서 이 파일을 고르세요.',
    counts: { classes: NUM_G3, classesWithStudents: withStudents, students: total, male: male, female: female, evaluated: evaluated, trans: 0, ruleStudents: 0, assigned: assigned },
    data: { g3Data: g3, classDone: done, g4Data: g4 }
  };
}

function downloadPreSyncSnapshot(){
  const snap = getPreSyncSnapshot();
  if(!snap){
    showToast('⚠️ 이 기기에 보관된 예전 자료가 없습니다.', 3000);
    return;
  }
  const obj = buildAllBackupFromPayload(snap.payload);
  if(obj.counts.students === 0){
    showToast('⚠️ 보관된 자료에 학생이 없습니다.', 3000);
    return;
  }
  const name = `반편성_기기자료_백업_${backupStamp()}.json`;
  if(saveJsonDownload(name, obj)){
    showToast(`💾 이 기기에 남아 있던 자료 ${obj.counts.students}명을 파일로 저장했습니다.\n${name}`, 4500);
  }
}

function countAssignedNow(){
  let n = 0;
  G4_SYMBOLS.forEach(sym => {
    n += (g4Data[sym] || []).filter(s => s && s.name && String(s.name).trim().length > 0).length;
  });
  return n;
}

function g4PlacementOfClass(cls){
  const ids = {};
  namedStudentsOf(cls).forEach(s => { ids[s.id] = true; });
  const rows = [];
  G4_SYMBOLS.forEach(sym => {
    (g4Data[sym] || []).forEach((s, i) => {
      if(s && ids[s.id]) rows.push({ 'class': sym, order: i + 1, name: s.name });
    });
  });
  return rows;
}

function buildClassBackup(cls){
  const list = namedStudentsOf(cls);
  const g = backupGenderCount(list);
  return {
    app: BK_APP,
    format: BK_FORMAT,
    version: BK_VERSION,
    kind: 'class',
    classNo: cls,
    classLabel: cls + '반',
    savedAt: new Date().toISOString(),
    savedAtMs: Date.now(),
    note: '반별 백업입니다. 불러오기 시 이 반(또는 선택한 한 반)의 1단계 명단·특성만 복원하며, 다른 반 자료와 2단계 배정은 건드리지 않습니다.',
    counts: {
      students: list.length,
      male: g.male,
      female: g.female,
      evaluated: list.filter(studentHasEval).length,
      trans: list.filter(s => s.isTrans).length,
      assigned: g4PlacementOfClass(cls).length
    },
    data: {
      g3Data: cloneJson(list),
      classDone: !!classDone[cls]
    },
    reference: {
      g4Placement: g4PlacementOfClass(cls)
    }
  };
}

function collectBackupStats(){
  const st = { classes: NUM_G3, classesWithStudents: 0, students: 0, male: 0, female: 0, evaluated: 0, trans: 0, ruleStudents: 0, assigned: 0 };
  for(let c=1; c<=NUM_G3; c++){
    const list = namedStudentsOf(c);
    if(list.length > 0) st.classesWithStudents++;
    st.students += list.length;
    const g = backupGenderCount(list);
    st.male += g.male;
    st.female += g.female;
    st.evaluated += list.filter(studentHasEval).length;
    st.trans += list.filter(s => s.isTrans).length;
    st.ruleStudents += list.filter(s => (Array.isArray(s.splitWith) && s.splitWith.length) || (Array.isArray(s.joinWith) && s.joinWith.length)).length;
  }
  st.assigned = countAssignedNow();
  return st;
}

function buildAllBackup(){
  const st = collectBackupStats();
  const g3 = {};
  const done = {};
  for(let c=1; c<=NUM_G3; c++){
    g3[c] = cloneJson(namedStudentsOf(c));
    done[c] = !!classDone[c];
  }
  const g4 = {};
  G4_SYMBOLS.forEach(sym => {
    g4[sym] = cloneJson((g4Data[sym] || []).filter(s => s && s.name && String(s.name).trim().length > 0));
  });
  return {
    app: BK_APP,
    format: BK_FORMAT,
    version: BK_VERSION,
    kind: 'all',
    classLabel: '전체(1~11반)',
    savedAt: new Date().toISOString(),
    savedAtMs: Date.now(),
    note: '전체 백업입니다. 1~11반 명단·특성과 2단계 배정이 함께 담깁니다. 불러올 때 현재 반만 복원하거나 전체를 복원할 수 있습니다.',
    counts: st,
    data: { g3Data: g3, classDone: done, g4Data: g4 }
  };
}

function saveJsonDownload(filename, obj){
  const text = JSON.stringify(obj, null, 2);
  try {
    const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { try { a.remove(); URL.revokeObjectURL(url); } catch(e){} }, 6000);
    return true;
  } catch(e){}
  try {
    const a = document.createElement('a');
    a.href = 'data:application/json;charset=utf-8,' + encodeURIComponent(text);
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { try { a.remove(); } catch(e){} }, 6000);
    return true;
  } catch(e){
    showToast('❌ 백업 파일을 만들지 못했습니다. 브라우저 저장 공간을 확인해 주세요.', 4000);
    return false;
  }
}

function downloadClassBackup(){
  const obj = buildClassBackup(curClass);
  if(obj.counts.students === 0){
    showToast(`⚠️ ${curClass}반에 저장할 학생이 없습니다.\n이름을 먼저 입력한 뒤 백업해 주세요.`, 3500);
    return;
  }
  const name = `반편성_${curClass}반_백업_${backupStamp()}.json`;
  if(saveJsonDownload(name, obj)){
    showToast(`💾 ${curClass}반 백업 저장 완료\n학생 ${obj.counts.students}명(남 ${obj.counts.male}·여 ${obj.counts.female}) · ${name}`, 4500);
  }
}

function downloadAllBackup(){
  const obj = buildAllBackup();
  if(obj.counts.students === 0){
    showToast('⚠️ 저장할 학생이 없습니다.\n1단계에서 이름을 먼저 입력해 주세요.', 3500);
    return;
  }
  const name = `반편성_전체_백업_${backupStamp()}.json`;
  if(saveJsonDownload(name, obj)){
    showToast(`💾 전체 백업 저장 완료\n학생 ${obj.counts.students}명(${obj.counts.classesWithStudents}개 반) + 2단계 배정 ${obj.counts.assigned}명 · ${name}`, 5000);
  }
}

function openBackupCenter(){
  const body = document.getElementById('backupCenterBody');
  if(!body) return;
  const n = namedStudentsOf(curClass).length;
  const st = collectBackupStats();
  body.innerHTML = `
    <div class="bk-opt">
      <div class="bk-opt-title">💾 현재 반(${curClass}반)만 백업</div>
      <div class="bk-opt-desc">${curClass}반 학생 ${n}명의 명단·특성만 담습니다. 다른 반 자료는 파일에 들어가지 않습니다.</div>
      <button class="btn pri bk-wide" onclick="closeBackupCenter(); downloadClassBackup()">반편성_${curClass}반_백업.json 내려받기</button>
    </div>
    <div class="bk-opt">
      <div class="bk-opt-title">💾 전체 백업 (1~11반 + 2단계 배정)</div>
      <div class="bk-opt-desc">11개 반 학생 ${st.students}명과 2단계 배정 ${st.assigned}명, 분반·합반 규칙까지 한 파일로 담습니다.</div>
      <button class="btn pri bk-wide" onclick="closeBackupCenter(); downloadAllBackup()">반편성_전체_백업.json 내려받기</button>
    </div>
    <div class="bk-opt">
      <div class="bk-opt-title">📂 백업 불러오기(복원)</div>
      <div class="bk-opt-desc">내려받아 둔 .json 파일을 골라 자료를 되살립니다. 반별 파일은 그 반만, 전체 파일은 현재 반만 또는 전체를 복원할 수 있습니다.</div>
      <button class="btn bk-wide" onclick="closeBackupCenter(); triggerBackupRestore()">파일 선택하기</button>
    </div>
    ${snapshotRescueHtml()}
    <div class="bk-note">※ 복원은 확인 창을 거친 뒤에만 실행됩니다. 준비되면 화면 아래 단추로 진행하세요.</div>
  `;
  document.getElementById('backupCenterModal').style.display = 'flex';
}

function closeBackupCenter(){
  document.getElementById('backupCenterModal').style.display = 'none';
}

// 지금 화면 자료보다 많은 학생이 '동기화 전 보관본'에 남아 있을 때만 복구 안내를 보여준다.
function snapshotRescueHtml(){
  const snap = getPreSyncSnapshot();
  if(!snap) return '';
  const now = getAllStudents().length;
  if(snap.students <= now) return '';
  return `
    <div class="bk-opt" style="border-color:#fcd34d; background:#fffbeb;">
      <div class="bk-opt-title">🛟 이 기기에 남아 있던 자료</div>
      <div class="bk-opt-desc">${esc(formatBackupTime(snap.savedAtMs))}에 이 기기에 저장돼 있던 <b>${snap.students}명</b> 자료가 보관돼 있습니다(지금 화면 ${now}명).<br>다른 기기 자료로 바뀌기 전의 사본이니, 필요하면 파일로 내려받아 복원하세요.</div>
      <button class="btn bk-wide" onclick="closeBackupCenter(); downloadPreSyncSnapshot()" style="border-color:#f59e0b; color:#b45309; background:#fff; font-weight:800;">🛟 기기 자료 ${snap.students}명 내려받기</button>
    </div>`;
}

function triggerBackupRestore(){
  const input = document.getElementById('backupFileInput');
  if(!input) return;
  input.value = '';
  input.click();
}

function validateBackupObject(obj){
  if(!obj || typeof obj !== 'object'){
    return { ok: false, reason: '파일 내용이 비어 있거나 올바른 JSON 형식이 아닙니다.' };
  }
  if(obj.app !== BK_APP || obj.format !== BK_FORMAT){
    return { ok: false, reason: '이 파일은 학급 반편성 프로그램의 백업 파일이 아닙니다. (파일에 "app": "class-placement" 표시가 있어야 합니다)' };
  }
  if(Number(obj.version) > BK_VERSION){
    return { ok: false, reason: `더 새로운 버전(v${obj.version})에서 만든 백업입니다. 프로그램을 최신으로 받은 뒤 다시 시도해 주세요.` };
  }
  if(obj.kind !== 'class' && obj.kind !== 'all'){
    return { ok: false, reason: '백업 종류(반별/전체) 정보가 없습니다.' };
  }
  const d = obj.data || {};
  if(obj.kind === 'class'){
    const cls = Number(obj.classNo);
    if(!(cls >= 1 && cls <= NUM_G3)){
      return { ok: false, reason: '반별 백업의 반 번호가 올바르지 않습니다.' };
    }
    if(!Array.isArray(d.g3Data)){
      return { ok: false, reason: '반별 백업의 학생 명단(g3Data)이 없습니다.' };
    }
    if(d.g3Data.filter(s => s && s.name && String(s.name).trim()).length === 0){
      return { ok: false, reason: `${cls}반 백업에 학생이 한 명도 없습니다(빈 백업).` };
    }
  } else {
    if(!d.g3Data || typeof d.g3Data !== 'object'){
      return { ok: false, reason: '전체 백업의 반별 명단(g3Data)이 없습니다.' };
    }
    if(!d.g4Data || typeof d.g4Data !== 'object'){
      return { ok: false, reason: '전체 백업의 2단계 배정(g4Data)이 없습니다.' };
    }
    let total = 0;
    for(let c=1; c<=NUM_G3; c++){
      const list = d.g3Data[c];
      if(Array.isArray(list)) total += list.filter(s => s && s.name && String(s.name).trim()).length;
    }
    if(total === 0){
      return { ok: false, reason: '전체 백업에 학생이 한 명도 없습니다(빈 백업).' };
    }
  }
  return { ok: true };
}

function handleBackupFileSelected(ev){
  const input = ev && ev.target;
  const file = input && input.files && input.files[0];
  if(!file) return;
  const filename = file.name || 'backup.json';
  if(input) input.value = '';
  if(file.size > 8 * 1024 * 1024){
    showBackupLoadError(filename, '파일이 너무 큽니다(8MB 초과). 반편성 백업 파일이 맞는지 확인해 주세요.');
    return;
  }
  const reader = new FileReader();
  reader.onload = function(){
    let obj = null;
    try {
      obj = JSON.parse(String(reader.result || ''));
    } catch(e){
      showBackupLoadError(filename, 'JSON 형식을 읽을 수 없습니다. 파일이 손상되었거나 반편성 백업 파일이 아닙니다.');
      return;
    }
    const check = validateBackupObject(obj);
    if(!check.ok){
      showBackupLoadError(filename, check.reason);
      return;
    }
    pendingRestore = { obj: obj, filename: filename };
    renderRestoreModal('choose');
  };
  reader.onerror = function(){
    showBackupLoadError(filename, '파일을 읽지 못했습니다. 다시 선택해 주세요.');
  };
  reader.readAsText(file, 'utf-8');
}

function showBackupLoadError(filename, reason){
  pendingRestore = null;
  document.getElementById('restoreModalTitle').textContent = '⚠️ 백업 파일을 열 수 없습니다';
  document.getElementById('restoreModalBody').innerHTML = `
    <div class="bk-file-card">
      <div class="bk-file-name">📄 ${esc(filename)}</div>
    </div>
    <div class="bk-danger">${esc(reason)}</div>
    <p class="bk-help">이 프로그램의 <b>[💾 백업]</b>으로 저장한 .json 파일만 복원할 수 있습니다.<br>파일을 다시 내려받아 시도해 주세요.</p>
    <div class="bk-actions">
      <button class="btn" onclick="closeRestoreModal()">닫기</button>
      <button class="btn pri" onclick="closeRestoreModal(); triggerBackupRestore()">다른 파일 고르기</button>
    </div>
  `;
  document.getElementById('restoreModal').style.display = 'flex';
}

function closeRestoreModal(){
  document.getElementById('restoreModal').style.display = 'none';
  pendingRestore = null;
}

function restoreSummaryHtml(obj){
  const c = obj.counts || {};
  const when = formatBackupTime(Number(obj.savedAtMs) || obj.savedAt);
  const kindLabel = obj.kind === 'class'
    ? `${obj.classNo}반 자료 (반별 백업)`
    : '전체 자료 (1~11반 + 2단계 배정)';
  const countsText = obj.kind === 'class'
    ? `학생 ${Number(c.students) || 0}명 (남 ${Number(c.male) || 0}·여 ${Number(c.female) || 0}) · 특성 입력 ${Number(c.evaluated) || 0}명`
    : `학생 ${Number(c.students) || 0}명 (남 ${Number(c.male) || 0}·여 ${Number(c.female) || 0}) · 2단계 배정 ${Number(c.assigned) || 0}명`;
  return `
    <div class="bk-file-card">
      <div class="bk-file-name">📄 ${esc(pendingRestore.filename)}</div>
      <div class="bk-file-row"><span>종류</span><b>${esc(kindLabel)}</b></div>
      <div class="bk-file-row"><span>저장 시각</span><b>${esc(when)}</b></div>
      <div class="bk-file-row"><span>내용</span><b>${countsText}</b></div>
    </div>
  `;
}

function renderRestoreModal(stage){
  if(!pendingRestore) return;
  const obj = pendingRestore.obj;
  const title = document.getElementById('restoreModalTitle');
  const body = document.getElementById('restoreModalBody');
  const fileCls = Number(obj.classNo) || 0;
  let html = restoreSummaryHtml(obj);

  if(stage === 'confirmAll'){
    const st = obj.counts || {};
    title.textContent = '⚠️ 전체 복원 — 마지막 확인';
    html += `
      <div class="bk-danger">
        <b>전체 복원</b>은 11개 반 명단과 2단계 배정을 <b>이 파일 내용으로 모두 덮어씁니다.</b><br>
        다른 선생님이 입력·수정한 내용까지 파일 저장 시점으로 되돌아가며, 되돌릴 수 없습니다.
      </div>
      <div class="bk-now">
        복원될 내용: 학생 ${Number(st.students) || 0}명 · 2단계 배정 ${Number(st.assigned) || 0}명<br>
        지금 이 화면: 전체 학생 ${getAllStudents().length}명 · 배정 ${countAssignedNow()}명
      </div>
      <div class="bk-actions">
        <button class="btn" onclick="renderRestoreModal('choose')">← 이전으로</button>
        <button class="btn danger-solid" onclick="runRestoreAll()">전체 덮어쓰기 실행</button>
      </div>
    `;
  } else if(obj.kind === 'class'){
    title.textContent = '📂 반별 백업 불러오기';
    const same = fileCls === curClass;
    html += `
      <div class="bk-warn">
        ${same
          ? `현재 반(<b>${fileCls}반</b>)의 명단·특성이 이 파일 내용으로 바뀝니다. 다른 반 자료는 그대로 둡니다.`
          : `이 파일은 <b>${fileCls}반</b> 자료입니다. 복원할 반을 골라 주세요. <b>한 반만</b> 바뀌고 다른 반 자료는 그대로 둡니다.`}
      </div>
      <div class="bk-now">
        지금 ${fileCls}반: 학생 ${namedStudentsOf(fileCls).length}명${same ? '' : ` · 지금 ${curClass}반: 학생 ${namedStudentsOf(curClass).length}명`}
      </div>
      <div class="bk-actions">
        <button class="btn" onclick="closeRestoreModal()">취소</button>
        <button class="btn pri" onclick="runRestoreClass(${fileCls})">${fileCls}반에 복원</button>
        ${same ? '' : `<button class="btn" onclick="runRestoreClass(${curClass})">현재 ${curClass}반에 복원</button>`}
      </div>
    `;
  } else {
    title.textContent = '📂 전체 백업 불러오기';
    html += `
      <div class="bk-warn">
        이 파일은 <b>전체 백업</b>(1~11반 + 2단계 배정)입니다. 복원 범위를 골라 주세요.<br>
        다른 선생님과 함께 쓰는 자료라면 <b>현재 반(${curClass}반)만 복원</b>이 안전합니다.
      </div>
      <div class="bk-now">
        지금 이 화면: ${curClass}반 학생 ${namedStudentsOf(curClass).length}명 · 전체 학생 ${getAllStudents().length}명 · 배정 ${countAssignedNow()}명
      </div>
      <div class="bk-actions">
        <button class="btn" onclick="closeRestoreModal()">취소</button>
        <button class="btn pri" onclick="runRestoreClass(${curClass})">현재 반(${curClass}반)만 복원</button>
        <button class="btn danger" onclick="renderRestoreModal('confirmAll')">전체 복원</button>
      </div>
    `;
  }
  body.innerHTML = html;
  document.getElementById('restoreModal').style.display = 'flex';
}

function normalizeRestoredStudent(raw, cls, idx){
  const s = (raw && typeof raw === 'object') ? cloneJson(raw) : {};
  s.id = (typeof s.id === 'string' && s.id.length > 0) ? safeId(s.id) : ('s_' + cls + '_r' + Date.now().toString(36) + '_' + idx);
  const num = parseInt(s.num, 10);
  s.num = (num > 0) ? num : (idx + 1);
  s.name = String(s.name || '').trim();
  s.gender = (s.gender === '여') ? '여' : '남';
  s.g3Class = cls;
  s.life = Number(s.life) || 0;
  s.agg = Number(s.agg) || 0;
  s.study = Number(s.study) || 0;
  if(s.baseScore !== undefined && s.baseScore !== null && s.baseScore !== ''){
    s.baseScore = Number(s.baseScore) || 0;
  } else {
    delete s.baseScore;
  }
  s.isSpec = !!s.isSpec;
  s.isModel = !!s.isModel;
  s.isParent = !!s.isParent;
  s.isTrans = !!s.isTrans;
  s.splitWith = Array.isArray(s.splitWith) ? s.splitWith.map(safeId) : [];
  s.joinWith = Array.isArray(s.joinWith) ? s.joinWith.map(safeId) : [];
  s.memos = Array.isArray(s.memos) ? s.memos.map(String) : [];
  return s;
}

function applyClassRestore(cls, rawList, rawDone, sourceCls){
  const list = (Array.isArray(rawList) ? rawList : [])
    .filter(s => s && typeof s === 'object')
    .map((s, i) => normalizeRestoredStudent(s, cls, i))
    .filter(s => s.name.length > 0);
  // 다른 반 파일을 이 반으로 옮겨 복원할 때만 학생 id를 새로 발급한다(기존 반과 id가 겹치지 않게).
  // 같은 반 복원·전체 복원은 2단계 배정이 id로 학생을 찾으므로 id를 그대로 둔다.
  if(sourceCls && Number(sourceCls) !== Number(cls)){
    const idMap = {};
    list.forEach((s, i) => {
      const oldId = s.id;
      const newId = 's_' + cls + '_r' + Date.now().toString(36) + '_' + i;
      if(oldId) idMap[oldId] = newId;
      s.id = newId;
    });
    list.forEach(s => {
      s.splitWith = s.splitWith.map(id => idMap[id] || id).filter(id => id !== s.id);
      s.joinWith = s.joinWith.map(id => idMap[id] || id).filter(id => id !== s.id);
    });
  }
  g3Data[cls] = list;
  classDone[cls] = !!rawDone;
  classDoneAt[cls] = Date.now();
  ensureClassSlots(cls);
  g3Data[cls].sort((a, b) => (a.num || 999) - (b.num || 999));
  return list.length;
}

function countNamedIn(rawList){
  return (Array.isArray(rawList) ? rawList : []).filter(s => s && s.name && String(s.name).trim().length > 0).length;
}

function pushRestoredClassToCloud(cls){
  markDirty('class_done_' + cls, true);
  markDirty('class_' + cls, true);
}

function refreshAfterRestore(){
  renderG3Tabs();
  renderStudentList();
  updateFooterStats();
  if(curStep === 2){
    renderBoard();
    renderSummaryBar();
  }
}

function runRestoreClass(cls){
  if(!pendingRestore) return;
  const obj = pendingRestore.obj;
  let rawList = [];
  let rawDone = false;
  if(obj.kind === 'class'){
    rawList = obj.data.g3Data || [];
    rawDone = !!obj.data.classDone;
  } else {
    rawList = (obj.data.g3Data || {})[cls] || [];
    rawDone = !!(obj.data.classDone || {})[cls];
  }
  if(countNamedIn(rawList) === 0){
    showToast(`⚠️ 이 파일에는 ${cls}반 학생 자료가 없습니다.\n복원하지 않았습니다.`, 3500);
    return;
  }
  const count = applyClassRestore(cls, rawList, rawDone, obj.kind === 'class' ? (Number(obj.classNo) || 0) : cls);
  rebuildBoard();
  autoSaveLocalOnly();
  pushRestoredClassToCloud(cls);
  closeRestoreModal();
  curClass = cls;
  applyDefaultStep1SubMode(curClass);
  refreshAfterRestore();
  const g = backupGenderCount(namedStudentsOf(cls));
  showToast(`✅ ${cls}반 복원 완료\n학생 ${count}명(남 ${g.male}·여 ${g.female}) · 클라우드에도 저장합니다.`, 4500);
}

function runRestoreAll(){
  if(!pendingRestore) return;
  const obj = pendingRestore.obj;
  const g3 = obj.data.g3Data || {};
  const doneMap = obj.data.classDone || {};
  let total = 0;
  for(let c=1; c<=NUM_G3; c++){
    total += applyClassRestore(c, g3[c], doneMap[c], c);
  }
  g4Map = mapFromLists(obj.data.g4Data);
  rebuildBoard();
  autoSaveLocalOnly();
  markDirty(G4_ROW, true);
  for(let c=1; c<=NUM_G3; c++) pushRestoredClassToCloud(c);
  closeRestoreModal();
  refreshAfterRestore();
  showToast(`✅ 전체 복원 완료\n학생 ${total}명 · 2단계 배정 ${countAssignedNow()}명을 파일 내용으로 덮어썼습니다.`, 5000);
}

/* ══ 17. 초기 로그인 게이트 (비밀번호 해시 검증 & 반 선택) ══
   비밀번호는 소스에 평문으로 두지 않는다. salt를 붙인 문자열의 SHA-256 해시와 비교한다.
   HTTPS/localhost에서는 Web Crypto(crypto.subtle)를 쓰고, http 환경에서는 같은 알고리즘의 순수 JS 구현을 쓴다. */
const GATE_SALT = 'class-placement-gate:v1:';
const GATE_PW_HASH = '70aa076e8742b9eede125a7ef42c39198f1977d91957d3b72bd8645d9b4c5aa4';
let selectedGateClass = 1;

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
]);

// crypto.subtle을 못 쓰는 http 환경용 순수 JS SHA-256
function sha256HexFallback(text){
  const s = String(text);
  let bytes;
  if(typeof TextEncoder !== 'undefined'){
    bytes = new TextEncoder().encode(s);
  } else {
    const u = unescape(encodeURIComponent(s));
    bytes = new Uint8Array(u.length);
    for(let i=0; i<u.length; i++) bytes[i] = u.charCodeAt(i);
  }
  const l = bytes.length;
  const total = ((l + 1 + 8 + 63) >> 6) << 6;
  const msg = new Uint8Array(total);
  msg.set(bytes);
  msg[l] = 0x80;
  const bits = l * 8;
  const dv = new DataView(msg.buffer);
  dv.setUint32(total - 8, Math.floor(bits / 0x100000000), false);
  dv.setUint32(total - 4, bits >>> 0, false);
  const H = new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]);
  const w = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for(let off = 0; off < total; off += 64){
    for(let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
    for(let i = 16; i < 64; i++){
      const s0 = rotr(w[i-15], 7) ^ rotr(w[i-15], 18) ^ (w[i-15] >>> 3);
      const s1 = rotr(w[i-2], 17) ^ rotr(w[i-2], 19) ^ (w[i-2] >>> 10);
      w[i] = (w[i-16] + s0 + w[i-7] + s1) >>> 0;
    }
    let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for(let i = 0; i < 64; i++){
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ ((~e) & g);
      const t1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  return Array.from(H).map(x => x.toString(16).padStart(8, '0')).join('');
}

async function sha256Hex(text){
  try{
    if(window.crypto && window.crypto.subtle && window.crypto.subtle.digest){
      const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text)));
      return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
    }
  } catch(e){}
  return sha256HexFallback(text);
}

// 자동 로그인을 켠 기기: 반 번호만 기억한다(비밀번호 원문은 저장하지 않음. 해시 앞부분 태그로 비번 변경 시 무효화)
const GATE_REMEMBER_KEY = 'class_placement_remember_v2';
function getRememberedAuth(){
  try{
    const raw = localStorage.getItem(GATE_REMEMBER_KEY);
    if(!raw) return null;
    const obj = JSON.parse(raw);
    if(!obj || obj.tag !== GATE_PW_HASH.slice(0, 16)) return null;
    const cls = Number(obj.cls);
    return (Number.isInteger(cls) && cls >= 1 && cls <= NUM_G3) ? { cls: cls } : null;
  } catch(e){ return null; }
}
function saveRememberedAuth(cls){
  try{
    localStorage.setItem(GATE_REMEMBER_KEY, JSON.stringify({ cls: String(cls), tag: GATE_PW_HASH.slice(0, 16), at: Date.now() }));
  } catch(e){}
}
function clearRememberedAuth(){ try{ localStorage.removeItem(GATE_REMEMBER_KEY); } catch(e){} }

function renderGateClasses(){
  const grid = document.getElementById('gateClassPicker');
  if(!grid) return;
  grid.innerHTML = '';
  for(let i=1; i<=NUM_G3; i++){
    const btn = document.createElement('button');
    btn.className = 'gate-class-btn' + (i === selectedGateClass ? ' selected' : '');
    btn.textContent = `${i}반`;
    btn.onclick = () => {
      selectedGateClass = i;
      renderGateClasses();
    };
    grid.appendChild(btn);
  }
}

function showGateError(msg){
  const errBox = document.getElementById('gateError');
  if(!errBox) return;
  errBox.textContent = msg;
  errBox.style.display = msg ? 'block' : 'none';
}

let gateBusy = false;
async function tryLoginGate(){
  if(gateBusy) return;
  const pwInput = document.getElementById('gatePwInput');
  const val = (pwInput.value || '').trim();
  if(!val){ showGateError('비밀번호를 입력해 주세요.'); pwInput.focus(); return; }

  gateBusy = true;
  try {
    const h = await sha256Hex(GATE_SALT + val);
    if(h !== GATE_PW_HASH){
      showGateError('비밀번호가 올바르지 않습니다. 다시 입력해 주세요.');
      pwInput.value = '';
      pwInput.focus();
      return;
    }
    showGateError('');
    pwInput.value = '';
    // '이 기기에서 자동 로그인' 체크 시에만 반 번호를 기억(비번 원문은 저장 안 함). 꺼져 있으면 기존 기억도 해제
    const rememberBox = document.getElementById('gateRemember');
    if(rememberBox && rememberBox.checked) saveRememberedAuth(selectedGateClass);
    else clearRememberedAuth();
    enterClass(selectedGateClass);
    showToast(`환영합니다! ${curClass}반 화면으로 입장했습니다.`);
  } finally {
    gateBusy = false;
  }
}

// 비밀번호가 확인된 뒤에만 기기에 저장된 명단을 불러와 화면에 그린다
function enterClass(cls){
  snapshotLocalBeforeSync();   // 동기화로 화면이 바뀌기 전, 이 기기의 자료를 한 벌 보관
  loadSavedLocalData();
  curClass = cls;
  myHomeroomClass = cls;
  selectedGateClass = cls;
  applyDefaultStep1SubMode(cls);   // 완료(✅)된 반이면 '2. 특성 평가'부터 연다
  try { sessionStorage.setItem('class_placement_auth', JSON.stringify({ cls })); } catch(e){}
  document.getElementById('loginGate').style.display = 'none';
  document.getElementById('currentTeacherBadge').textContent = `🏫 ${cls}반 담임`;
  goStep(1);
  renderG3Tabs();
  renderStudentList();
  initCloudSync();
}

async function logoutGate(){
  await flushDirtyRows();
  if(dirtyCount()){
    showConfirm('⚠️ 아직 서버에 저장되지 않은 내용이 있습니다.<br>지금 로그아웃하면 이 기기에서 다시 로그인할 때 저장됩니다. 로그아웃할까요?', doLogout);
    return;
  }
  doLogout();
}

function doLogout(){
  cloudFailed = false;   // 이미 확인했으므로 나가기 경고를 다시 띄우지 않는다
  clearRememberedAuth();
  try { sessionStorage.removeItem('class_placement_auth'); } catch(e){}
  location.reload();   // 화면과 메모리에 남은 명단까지 비운다
}

function openClassSwitchModal(){
  const grid = document.getElementById('switchClassGrid');
  grid.innerHTML = '';
  for(let i=1; i<=NUM_G3; i++){
    const btn = document.createElement('button');
    btn.className = 'gate-class-btn' + (i === curClass ? ' selected' : '');
    btn.textContent = `${i}반`;
    btn.onclick = () => {
      curClass = i;
      myHomeroomClass = curClass;
      applyDefaultStep1SubMode(curClass);
      document.getElementById('currentTeacherBadge').textContent = `🏫 ${curClass}반 담임`;
      try { sessionStorage.setItem('class_placement_auth', JSON.stringify({ cls: curClass })); } catch(e){}
      // 자동 로그인이 켜져 있으면 이 기기의 기억된 반도 함께 바꾼다(로그아웃하면 해제)
      if(getRememberedAuth()) saveRememberedAuth(curClass);

      closeClassSwitchModal();
      goStep(1);
      renderG3Tabs();
      renderStudentList();
      showToast(`${curClass}반으로 이동했습니다.`);
    };
    grid.appendChild(btn);
  }
  document.getElementById('classSwitchModal').style.display = 'flex';
}

function closeClassSwitchModal(){
  document.getElementById('classSwitchModal').style.display = 'none';
}

function initAppAuth(){
  renderGateClasses();
  try { localStorage.removeItem('class_placement_remember'); } catch(e){}   // 예전 방식의 자동 로그인 정보 정리

  // 새로고침(F5)이거나 자동 로그인을 켠 기기면 로그인 유지, 새로 연 경우에는 비밀번호를 다시 묻는다
  let isReload = false;
  try {
    const navEntries = performance.getEntriesByType('navigation');
    if(navEntries && navEntries.length > 0){
      isReload = (navEntries[0].type === 'reload');
    } else if(performance.navigation){
      isReload = (performance.navigation.type === 1);
    }
  } catch(e){}
  let savedCls = 0;
  try { savedCls = Number(JSON.parse(sessionStorage.getItem('class_placement_auth')).cls) || 0; } catch(e){}
  const rem = getRememberedAuth();
  const cls = (isReload && savedCls >= 1 && savedCls <= NUM_G3) ? savedCls : ((rem && rem.cls) || 0);

  if(cls){
    enterClass(cls);
    if(!isReload) showToast(`🔓 자동 로그인 · ${cls}반으로 입장했습니다.`);
    return;
  }
  try { sessionStorage.removeItem('class_placement_auth'); } catch(e){}
  const remBox = document.getElementById('gateRemember');
  if(remBox) remBox.checked = false;
  document.getElementById('loginGate').style.display = 'flex';
  document.getElementById('gatePwInput').value = '';
  showGateError('');
  setTimeout(() => {
    const inEl = document.getElementById('gatePwInput');
    if(inEl) inEl.focus();
  }, 100);
}

/* ══ 18. 모바일 좌우 스와이프 반 이동 ══ */
(function initSwipeNav(){
  let startX = 0, startY = 0, ignoreSwipe = false;

  document.addEventListener('touchstart', (e) => {
    if(e.touches.length !== 1){ ignoreSwipe = true; return; }
    const t = e.target;
    // 카드 드래그, 가로 스크롤 영역(탭, 원적표), 텍스트영역에서는 스와이프 무시
    if(t.closest('.s-card, .class-tabs, .origin-table-wrap, .modal-overlay, .gate-overlay, textarea, select, input')){
      ignoreSwipe = true;
      return;
    }
    ignoreSwipe = false;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
  }, { passive: true });

  document.addEventListener('touchend', (e) => {
    if(ignoreSwipe || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - startX;
    const dy = e.changedTouches[0].clientY - startY;

    // 수평 스와이프 판정 (최소 65px 이상, 수직 이동의 1.6배 이상)
    if(Math.abs(dx) < 65 || Math.abs(dx) < Math.abs(dy) * 1.6) return;

    if(curStep === 1){
      if(dx < 0 && curClass < NUM_G3){
        curClass++;
        applyDefaultStep1SubMode(curClass);
        renderG3Tabs();
        renderStudentList();
        showToast(`${curClass}반`, 900);
      } else if(dx > 0 && curClass > 1){
        curClass--;
        applyDefaultStep1SubMode(curClass);
        renderG3Tabs();
        renderStudentList();
        showToast(`${curClass}반`, 900);
      }
    } else if(curStep === 2 && viewMode === '4th' && viewLayout === 'single'){
      const idx = G4_SYMBOLS.indexOf(curSingleG4);
      if(dx < 0 && idx < G4_SYMBOLS.length - 1){
        curSingleG4 = G4_SYMBOLS[idx + 1];
        renderG4SingleTabs();
        renderBoard();
        showToast(`${curSingleG4}반`, 900);
      } else if(dx > 0 && idx > 0){
        curSingleG4 = G4_SYMBOLS[idx - 1];
        renderG4SingleTabs();
        renderBoard();
        showToast(`${curSingleG4}반`, 900);
      }
    }
  }, { passive: true });
})();

// 초기화 (명단은 로그인 확인 뒤 enterClass에서 불러온다)
initAppAuth();
