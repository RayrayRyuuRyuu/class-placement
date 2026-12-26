/* ══ 4. 1단계: 명단 입력(1~25번) & 특성 평가 화면 ══ */
function renderRosterView(){
  const wrap = document.getElementById('rosterInputWrap');
  wrap.innerHTML = '';

  const grid = document.createElement('div');
  grid.className = 'roster-grid';

  const list = g3Data[curClass].slice().sort((a,b) => (a.num || 999) - (b.num || 999));
  list.forEach((s, idx) => {
    const num = s.num || (idx + 1);
    const hasName = s.name && s.name.trim().length > 0;
    const item = document.createElement('div');
    item.className = 'roster-row' + (hasName ? ' has-name' : '');
    item.id = `roster_row_${s.id}`;
    item.innerHTML = `
      <span class="roster-num">${num}번</span>
      <input type="text" class="roster-name-input" id="roster_name_${idx}"
        value="${esc(s.name)}" placeholder="이름"
        oninput="handleRosterNameInput('${s.id}', this.value, this, ${idx})"
        onkeydown="handleRosterNameKeyDown(event, ${idx})">
      <button type="button" class="gender-input-box ${s.gender === '남' ? 'm' : 'f'}" id="roster_gender_${idx}"
        onclick="toggleRosterGender('${s.id}', ${idx})"
        title="클릭하여 남/여 변경">${s.gender}</button>
    `;
    grid.appendChild(item);
  });

  wrap.appendChild(grid);

  const actionRow = document.createElement('div');
  actionRow.style.cssText = 'display:flex; justify-content:flex-end; gap:8px; flex-wrap:wrap; margin:10px auto 0; max-width:560px;';
  actionRow.innerHTML = `
    <button class="btn" style="padding:9px 14px; font-weight:800; border-style:dashed;" onclick="openPasteModal()">📋 명렬표 붙여넣기</button>
    <button class="btn" style="padding:9px 14px; font-weight:800; border-style:dashed;" onclick="addRosterSlot()">＋ 번호 추가</button>
  `;
  wrap.appendChild(actionRow);
}

function handleRosterNameInput(id, val, el, idx){
  const s = findStudentById(id);
  if(!s) return;
  let text = val;

  // 이름 뒤에 띄어쓰기 + 남/여 입력 시 성별 자동 변경
  const mMatch = text.match(/^(.*?)\s+(남)$/);
  const fMatch = text.match(/^(.*?)\s+(여)$/);

  if(mMatch && mMatch[1].trim().length > 0){
    s.name = mMatch[1].trim();
    s.gender = '남';
    el.value = s.name;
    const gBtn = document.getElementById(`roster_gender_${idx}`);
    if(gBtn){
      gBtn.textContent = '남';
      gBtn.className = 'gender-input-box m';
    }
  } else if(fMatch && fMatch[1].trim().length > 0){
    s.name = fMatch[1].trim();
    s.gender = '여';
    el.value = s.name;
    const gBtn = document.getElementById(`roster_gender_${idx}`);
    if(gBtn){
      gBtn.textContent = '여';
      gBtn.className = 'gender-input-box f';
    }
  } else {
    s.name = text.trim();
  }

  const row = document.getElementById(`roster_row_${id}`);
  if(row) row.classList.toggle('has-name', s.name.length > 0);
  updateG3TabSummary(curClass);
  updateFooterStats();
  autoSaveLocal();
}

function handleRosterNameKeyDown(e, idx){
  if(e.key === 'Enter'){
    e.preventDefault();
    const nextInput = document.getElementById(`roster_name_${idx + 1}`);
    if(nextInput) nextInput.focus();
  }
}

function handleRosterGenderInput(id, val, el, idx){
  const s = findStudentById(id);
  if(!s) return;
  const v = val.trim().toLowerCase();
  if(v.includes('ㄴ') || v.includes('남') || v === 's'){
    s.gender = '남';
    el.value = 'ㄴ';
    el.className = 'gender-input-box m';
  } else if(v.includes('ㅇ') || v.includes('여') || v === 'd'){
    s.gender = '여';
    el.value = 'ㅇ';
    el.className = 'gender-input-box f';
  } else {
    el.value = s.gender;
  }
  renderG3Tabs();
  updateFooterStats();
  autoSaveLocal();
}

function handleRosterGenderKeyDown(e, idx){
  if(e.key === 'Enter' || e.key === 'Tab'){
    if(e.key === 'Enter') e.preventDefault();
    const nextInput = document.getElementById(`roster_name_${idx + 1}`);
    if(nextInput){
      e.preventDefault();
      nextInput.focus();
    }
  }
}

function toggleRosterGender(id, idx){
  const s = findStudentById(id);
  if(s){
    s.gender = s.gender === '남' ? '여' : '남';
    const el = document.getElementById(`roster_gender_${idx}`);
    if(el){
      el.textContent = s.gender;
      el.className = `gender-input-box ${s.gender === '남' ? 'm' : 'f'}`;
    }
    updateG3TabSummary(curClass);
    updateFooterStats();
    autoSaveLocal();
  }
}

function addRosterSlot(){
  const maxNum = g3Data[curClass].reduce((m, s) => Math.max(m, s.num || 0), 25);
  const nextNum = maxNum + 1;
  const id = 's_' + curClass + '_n_' + nextNum + '_' + Math.random().toString(36).slice(2, 6);
  g3Data[curClass].push({
    id, num: nextNum, name: '', gender: '남', g3Class: curClass,
    life: 0, agg: 0, study: 0, isSpec: false, isModel: false, isParent: false, isTrans: false,
    splitWith: [], joinWith: [], memos: []
  });
  renderRosterView();
  autoSaveLocal();
}

function updateStudentNum(id, val){
  const s = findStudentById(id);
  if(s){
    const n = parseInt(val, 10);
    if(!isNaN(n) && n > 0) s.num = n;
    renderStudentList();
    autoSaveLocal();
  }
}

function renderStudentList(){
  ensureClassSlots(curClass);
  const isDone = !!classDone[curClass];

  const btnR = document.getElementById('btnModeRoster');
  const btnE = document.getElementById('btnModeEval');
  const rosterWrap = document.getElementById('rosterInputWrap');
  const compactWrap = document.getElementById('studentCompactList');

  if(btnR && btnE){
    btnR.style.background = step1SubMode === 'roster' ? '#e2e8f0' : '#fff';
    btnE.style.background = step1SubMode === 'evaluate' ? '#e2e8f0' : '#fff';
  }

  // 완료 버튼 및 비우기 버튼 UI 갱신 (각자 반 번호 명시)
  const btnDone = document.getElementById('btnClassDone');
  if(btnDone){
    if(step1SubMode === 'roster'){
      btnDone.textContent = `➡️ ${curClass}반 명단 입력 완료`;
      btnDone.className = 'btn pri';
    } else if(isDone){
      btnDone.textContent = `✏️ ${curClass}반 수정하기`;
      btnDone.className = 'btn warn';
    } else {
      btnDone.textContent = `✅ ${curClass}반 입력 완료`;
      btnDone.className = 'btn pri';
    }
  }

  const btnClear = document.getElementById('btnClearClass');
  if(btnClear){
    btnClear.textContent = `🗑️ ${curClass}반 비우기`;
  }

  if(step1SubMode === 'roster'){
    rosterWrap.style.display = 'block';
    compactWrap.style.display = 'none';
    renderRosterView();
    updateFooterStats();
    return;
  }

  rosterWrap.style.display = 'none';
  compactWrap.style.display = 'block';
  compactWrap.innerHTML = '';

  // 특성 평가 화면: 이름이 입력된 학생만 번호순으로 표시 (빈 번호는 결번/전출로 자동 제외)
  let filledStudents = g3Data[curClass].filter(s => s.name && s.name.trim().length > 0);
  filledStudents.sort((a,b) => (a.num || 999) - (b.num || 999));

  let mList = filledStudents.filter(s => s.gender === '남');
  let fList = filledStudents.filter(s => s.gender === '여');

  if(filledStudents.length === 0){
    compactWrap.innerHTML = `
      <div style="background:#fff; border:1px dashed #cbd5e1; border-radius:14px; padding:28px; text-align:center;">
        <div style="font-size:28px; margin-bottom:8px;">📝</div>
        <div style="font-weight:800; color:#334155; margin-bottom:6px;">아직 ${curClass}반 명단이 입력되지 않았어요!</div>
        <div style="font-size:12.5px; color:#64748b; margin-bottom:14px;">1~25번 출석부 명단을 먼저 입력하거나 샘플 데이터를 채워보세요.</div>
        <button class="btn pri" onclick="setStep1SubMode('roster')">📝 1~25번 명단 입력하러 가기</button>
      </div>
    `;
    updateFooterStats();
    return;
  }

  const wrap = document.createElement('div');
  wrap.className = 'input-gender-split';

  // ㄴ (남학생)
  const colM = document.createElement('div');
  colM.className = 'input-gender-col col-m';
  colM.innerHTML = `
    <div class="input-gender-header">
      <div class="input-gender-title" style="display:flex; align-items:center; justify-content:space-between; width:100%;">
        <span style="font-weight:900; color:#1d4ed8; font-size:14px;">👦 남학생 <span style="font-size:12px; font-weight:700; color:#64748b;">(${mList.length}명)</span></span>
        <button class="btn" style="padding:3px 8px; font-size:11px;" onclick="setStep1SubMode('roster')">출석부 수정</button>
      </div>
    </div>
    <div id="inputLaneM" class="input-lane" style="display:flex; flex-direction:column; gap:6px; margin-top:8px;"></div>
  `;

  // ㅇ (여학생)
  const colF = document.createElement('div');
  colF.className = 'input-gender-col col-f';
  colF.innerHTML = `
    <div class="input-gender-header">
      <div class="input-gender-title" style="display:flex; align-items:center; justify-content:space-between; width:100%;">
        <span style="font-weight:900; color:#db2777; font-size:14px;">👧 여학생 <span style="font-size:12px; font-weight:700; color:#64748b;">(${fList.length}명)</span></span>
        <button class="btn" style="padding:3px 8px; font-size:11px;" onclick="setStep1SubMode('roster')">출석부 수정</button>
      </div>
    </div>
    <div id="inputLaneF" class="input-lane" style="display:flex; flex-direction:column; gap:6px; margin-top:8px;"></div>
  `;

  wrap.appendChild(colM);
  wrap.appendChild(colF);
  compactWrap.appendChild(wrap);

  const laneM = colM.querySelector('#inputLaneM');
  const laneF = colF.querySelector('#inputLaneF');

  if(mList.length === 0){
    laneM.innerHTML = '<div style="padding:16px; text-align:center; color:#94a3b8; font-size:12.5px;">입력된 남학생이 없습니다.</div>';
  } else {
    mList.forEach(s => laneM.appendChild(isDone ? createDoneRow(s, s.num || '') : createInputRow(s, s.num || '')));
  }

  if(fList.length === 0){
    laneF.innerHTML = '<div style="padding:16px; text-align:center; color:#94a3b8; font-size:12.5px;">입력된 여학생이 없습니다.</div>';
  } else {
    fList.forEach(s => laneF.appendChild(isDone ? createDoneRow(s, s.num || '') : createInputRow(s, s.num || '')));
  }

  updateFooterStats();
}

function createDoneRow(s, num){
  const row = document.createElement('div');
  row.className = 'st-row is-filled' + (s.isTrans ? ' is-trans' : '');
  const score = calcStudentScore(s);

  const badges = [];
  const baseVal = getBaseLevel(s);
  if(baseVal > 0) badges.push(`<span class="done-badge base-num" title="기본 단계(1~5단계 · 높을수록 우수·모범 / 부담점수와 무관)">${baseVal}단계</span>`);
  if(s.isModel) badges.push(`<span class="done-badge model">모범</span>`);
  if(s.life > 0) badges.push(`<span class="done-badge life">생활${s.life}</span>`);
  if(s.agg > 0) badges.push(`<span class="done-badge agg">공격${s.agg}</span>`);
  if(s.study > 0) badges.push(`<span class="done-badge study">학습${s.study}</span>`);
  if(s.isSpec) badges.push(`<span class="done-badge spec">특수</span>`);
  if(s.isParent) badges.push(`<span class="done-badge parent">학부모</span>`);
  if(s.isTrans) badges.push(`<span class="done-badge trans">전학</span>`);

  (s.splitWith || []).forEach(tId => {
    const t = findStudentById(tId);
    if(t) badges.push(`<span class="rule-chip split">✂️${esc(t.name || '미정')}(${t.g3Class})</span>`);
  });
  (s.joinWith || []).forEach(tId => {
    const t = findStudentById(tId);
    if(t) badges.push(`<span class="rule-chip join">🤝${esc(t.name || '미정')}(${t.g3Class})</span>`);
  });
  (s.memos || []).forEach(memo => {
    badges.push(`<span class="rule-chip memo">📝${esc(memo)}</span>`);
  });

  row.innerHTML = `
    <div class="st-left">
      <span class="st-num">${s.num || num}번</span>
      <span class="done-name">${esc(s.name)}</span>
    </div>
    <div class="st-right">
      ${(badges.length || score > 0) ? `<div class="pill-bar">
        ${badges.join('')}
        ${score > 0 ? `<span class="done-score" title="지도 부담점수(생활+공격+학습+특수3+학부모1)">부담 ${score}점</span>` : ''}
      </div>` : ''}
    </div>
  `;
  return row;
}

function createInputRow(s, num){
  const row = document.createElement('div');
  const isFilled = s.name && s.name.trim().length > 0;
  const baseVal = getBaseLevel(s);
  row.className = 'st-row' + (isFilled ? ' is-filled' : ' is-empty') + (s.isTrans ? ' is-trans' : '');

  const hasSplit = (s.splitWith && s.splitWith.length > 0);
  const hasJoin = (s.joinWith && s.joinWith.length > 0);
  const hasMemo = (s.memos && s.memos.length > 0);

  // 칩 렌더링
  const chips = [];
  (s.splitWith || []).forEach(tId => {
    const t = findStudentById(tId);
    if(t) chips.push(`<span class="rule-chip split">✂️${esc(t.name || '미정')}(${t.g3Class}) <span class="del" onclick="removeRule('${s.id}','${tId}','split')">✕</span></span>`);
  });
  (s.joinWith || []).forEach(tId => {
    const t = findStudentById(tId);
    if(t) chips.push(`<span class="rule-chip join">🤝${esc(t.name || '미정')}(${t.g3Class}) <span class="del" onclick="removeRule('${s.id}','${tId}','join')">✕</span></span>`);
  });
  (s.memos || []).forEach((memo, mIdx) => {
    chips.push(`<span class="rule-chip memo">📝${esc(memo)} <span class="del" onclick="removeMemo('${s.id}', ${mIdx})">✕</span></span>`);
  });

  row.innerHTML = `
    <div class="st-left">
      <input type="number" class="st-num-input" value="${s.num || num}" onchange="updateStudentNum('${s.id}', this.value)" title="출석번호">
      <input type="text" class="st-name" placeholder="이름" value="${esc(s.name)}"
        oninput="handleNameInput('${s.id}', this.value, this)"
        onchange="updateName('${s.id}', this.value)">
    </div>

    <div class="st-right">
      <!-- 위 줄: 특성 평가 버튼들 -->
      <div class="btn-row row-top">
        <button class="pill base ${baseVal > 0 ? 'on' : ''}" onclick="openScorePopover(event, '${s.id}', 'baseScore', 5)" title="기본 단계(1~5단계 · 높을수록 우수·모범 / 부담점수와 무관)">${baseVal > 0 ? baseVal + '단계' : '기본'}</button>
        <button class="pill model ${s.isModel ? 'on' : ''}" onclick="toggleFlag('${s.id}', 'isModel')">모범</button>
        <button class="pill life ${s.life > 0 ? 'on' : ''}" onclick="openScorePopover(event, '${s.id}', 'life', 3)">생활${s.life || 0}</button>
        <button class="pill agg ${s.agg > 0 ? 'on' : ''}" onclick="openScorePopover(event, '${s.id}', 'agg', 3)">공격${s.agg || 0}</button>
        <button class="pill study ${s.study > 0 ? 'on' : ''}" onclick="openScorePopover(event, '${s.id}', 'study', 2)">학습${s.study || 0}</button>
        <button class="pill spec ${s.isSpec ? 'on' : ''}" onclick="toggleFlag('${s.id}', 'isSpec')">특수</button>
        <button class="pill parent ${s.isParent ? 'on' : ''}" onclick="toggleFlag('${s.id}', 'isParent')">학부모</button>
      </div>

      <!-- 아래 줄: 편성 및 메모 규칙 버튼들 + 우측 삭제 -->
      <div class="btn-row row-bottom">
        <button class="pill trans ${s.isTrans ? 'on' : ''}" onclick="toggleFlag('${s.id}', 'isTrans')">전학</button>
        <button class="pill sub-act ${hasSplit ? 'has-split' : ''}" onclick="openRuleModal('${s.id}', 'split')">분반</button>
        <button class="pill sub-act ${hasJoin ? 'has-join' : ''}" onclick="openRuleModal('${s.id}', 'join')">합반</button>
        <button class="pill sub-act ${hasMemo ? 'has-memo' : ''}" onclick="openMemoModal('${s.id}')">메모</button>
        <button class="btn danger" style="padding:2px 7px; font-size:10px; border-radius:5px;" onclick="clearOrDeleteStudent('${s.id}')" title="지우기">✕</button>
      </div>

      ${chips.length ? `<div class="rule-chips" style="justify-content:flex-start; margin-top:2px;">${chips.join('')}</div>` : ''}
    </div>
  `;
  return row;
}

function handleNameInput(id, val, inputEl){
  const s = findStudentById(id);
  if(s){
    s.name = val;
    const row = inputEl.closest('.st-row');
    const isFilled = val.trim().length > 0;
    if(row){
      row.classList.toggle('is-filled', isFilled);
      row.classList.toggle('is-empty', !isFilled);

    }
  }
}

/* 1~5단계(baseScore)는 '5단계가 우수·모범'을 뜻하는 등급이다. 지도 부담점수와는 별개. */
function getBaseLevel(s){
  if(!s) return 0;
  const v = (s.baseScore !== undefined && s.baseScore !== null) ? Number(s.baseScore) : 0;
  if(isNaN(v)) return 0;
  return Math.max(0, Math.min(5, Math.round(v)));
}

function calcStudentScore(s){
  if(!s) return 0;
  if(s.isTrans) return 0;
  // 부담점수 = 생활 + 공격 + 학습 + 특수(3) + 학부모(1)
  // 기본 단계(baseScore 1~5)는 부담점수에 포함하지 않는다.
  let pts = 0;
  pts += (s.life || 0);
  pts += (s.agg || 0);
  pts += (s.study || 0);
  if(s.isSpec) pts += 3;
  if(s.isParent) pts += 1;
  return pts;
}

function toggleGender(id){
  const s = findStudentById(id);
  if(s){ s.gender = s.gender === '남' ? '여' : '남'; renderStudentList(); renderG3Tabs(); autoSaveLocal(); }
}


let activeScoreId = null;
let activeScoreKey = null;

function openScorePopover(e, sId, key, maxVal){
  e.stopPropagation();
  const activeScoreStudent = findStudentById(sId);
  activeScoreId = sId;
  activeScoreKey = key;
  if(!activeScoreStudent) return;

  const keyLabels = { baseScore: '기본 단계(1~5)', life: '생활부진', agg: '공격성', study: '학습부진' };
  const pop = document.getElementById('scorePopover');
  const curVal = key === 'baseScore'
    ? ((activeScoreStudent.baseScore !== undefined && activeScoreStudent.baseScore !== null) ? Number(activeScoreStudent.baseScore) : 0)
    : (activeScoreStudent[key] || 0);

  let optsHtml = '';
  if(key === 'baseScore'){
    for(let v = 0; v <= 5; v++){
      const isSel = (v === curVal);
      optsHtml += `
        <button class="pop-opt ${isSel ? 'selected' : ''}" onclick="selectScoreValue(${v})" title="${v === 0 ? '미입력 (부담점수 0점)' : '기본 ' + v + '단계 · ' + (v >= 4 ? '우수·모범' : '보통')}">
          <span style="font-size:14px; font-weight:800;">${v}</span>
        </button>
      `;
    }
    optsHtml = `<div class="pop-num-grid">${optsHtml}</div>
      <div style="font-size:10.5px; color:#64748b; font-weight:700; line-height:1.4; margin-top:8px;">※ 단계가 높을수록 <b>우수·모범</b> 학생입니다.<br>지도 부담점수와는 별개로 계산됩니다.</div>`;
  } else {
    for(let v = 0; v <= maxVal; v++){
      const isSel = (v === curVal);
      optsHtml += `
        <button class="pop-opt ${isSel ? 'selected' : ''}" onclick="selectScoreValue(${v})">
          <span>${v === 0 ? '0 (해당없음)' : v + '단계'}</span>
          <span style="font-size:11px; color:${isSel ? 'var(--pri)' : '#94a3b8'};">${v}점</span>
        </button>
      `;
    }
  }

  pop.innerHTML = `
    <div class="pop-hdr">
      <span>${keyLabels[key]} 선택</span>
      <span style="cursor:pointer;" onclick="closeScorePopover()">✕</span>
    </div>
    ${optsHtml}
  `;

  const rect = e.currentTarget.getBoundingClientRect();
  pop.style.display = 'flex';
  const popW = key === 'baseScore' ? 186 : 160;
  pop.style.minWidth = popW + 'px';
  let left = rect.left;
  if(left + popW > window.innerWidth - 10) left = window.innerWidth - popW - 10;
  if(left < 10) left = 10;

  let top = rect.bottom + 4;
  const estH = key === 'baseScore' ? 205 : 180;
  if(top + estH > window.innerHeight) top = Math.max(10, rect.top - estH);

  pop.style.left = left + 'px';
  pop.style.top = top + 'px';
}

function selectScoreValue(val){
  // 창이 떠 있는 동안 동기화됐을 수 있으므로 학생을 다시 찾는다
  const s = findStudentById(activeScoreId);
  if(s && activeScoreKey){
    s[activeScoreKey] = val;
    closeScorePopover();
    renderStudentList();
    autoSaveLocal();
  }
}

function closeScorePopover(){
  const pop = document.getElementById('scorePopover');
  if(pop) pop.style.display = 'none';
}

function cycleScore(id, key, maxVal){
  const s = findStudentById(id);
  if(s){
    s[key] = ((s[key] || 0) + 1) % (maxVal + 1);
    renderStudentList();
    autoSaveLocal();
  }
}

function toggleFlag(id, key){
  const s = findStudentById(id);
  if(s){ s[key] = !s[key]; renderStudentList(); renderG3Tabs(); autoSaveLocal(); }
}

function updateName(id, val){
  const s = findStudentById(id);
  if(s){
    s.name = val.trim();
    renderG3Tabs();
    renderStudentList();
    autoSaveLocal();
  }
}

function addSingleRow(gender){
  const id = 's_' + curClass + '_' + (gender === '남' ? 'm' : 'f') + '_' + Date.now() + '_' + Math.random().toString(36).slice(2,5);
  g3Data[curClass].push({
    id, name: '', gender: gender || '남', g3Class: curClass,
    life: 0, agg: 0, study: 0, isSpec: false, isModel: false, isParent: false, isTrans: false,
    splitWith: [], joinWith: [], memos: []
  });
  renderStudentList();
  renderG3Tabs();
  autoSaveLocal();
}

function addStudentRow(){
  addSingleRow('남');
}

function clearOrDeleteStudent(id){
  const s = findStudentById(id);
  if(!s) return;
  // 다른 학생에게 걸려 있던 분반·합반 규칙과 배정도 함께 정리한다
  const touched = new Set([curClass]);
  for(let c=1; c<=NUM_G3; c++){
    g3Data[c].forEach(st => {
      if((st.splitWith || []).includes(id) || (st.joinWith || []).includes(id)){
        st.splitWith = (st.splitWith || []).filter(x => x !== id);
        st.joinWith = (st.joinWith || []).filter(x => x !== id);
        touched.add(c);
      }
    });
  }
  if((s.num || 0) > 25){
    g3Data[curClass] = g3Data[curClass].filter(x => x.id !== id);
  } else {
    s.name = ''; s.gender = '남';
    s.life = 0; s.agg = 0; s.study = 0;
    delete s.baseScore;
    s.isSpec = false; s.isModel = false; s.isParent = false; s.isTrans = false;
    s.splitWith = []; s.joinWith = []; s.memos = [];
  }
  if(g4Map[id]){ delete g4Map[id]; markDirty(G4_ROW); }
  rebuildBoard();
  renderStudentList();
  renderG3Tabs();
  touched.forEach(c => autoSaveLocal(c));
}

function clearCurrentClass(){
  if(myHomeroomClass && curClass !== myHomeroomClass){
    showConfirm(`⚠️ 현재 선생님은 [${myHomeroomClass}반] 담당입니다.<br>정말 다른 반인 <b>[${curClass}반]</b> 학생 목록을 모두 비울까요?`, () => {
      doClearCurrentClass();
    });
    return;
  }
  showConfirm(`${curClass}반 학생 목록을 모두 비울까요?`, () => {
    doClearCurrentClass();
  });
}

function doClearCurrentClass(){
  g3Data[curClass] = [];
  ensureClassSlots(curClass);
  renderG3Tabs();
  renderStudentList();
  autoSaveLocal(curClass);
  showToast(`${curClass}반이 초기화되었습니다.`);
}

function findStudentById(id){
  for(let c=1; c<=NUM_G3; c++){
    for(const s of g3Data[c]){
      if(s.id === id) return s;
    }
  }
  return null;
}

/* ══ 5. ＋ 메뉴 (분반 / 합반 / 메모) ══ */
function openPlusMenu(e, sId){
  e.stopPropagation();
  activePlusStudentId = sId;
  const menu = document.getElementById('plusMenu');
  const rect = e.currentTarget.getBoundingClientRect();
  menu.style.left = Math.min(window.innerWidth - 150, rect.left) + 'px';
  menu.style.top = (rect.bottom + 4) + 'px';
  menu.style.display = 'flex';
}

function triggerPlusAction(action){
  document.getElementById('plusMenu').style.display = 'none';
  if(action === 'split') openRuleModal(activePlusStudentId, 'split');
  else if(action === 'join') openRuleModal(activePlusStudentId, 'join');
  else if(action === 'memo') openMemoModal(activePlusStudentId);
}

window.addEventListener('click', () => {
  const menu = document.getElementById('plusMenu');
  if(menu) menu.style.display = 'none';
  const pop = document.getElementById('dotPopover');
  if(pop) pop.style.display = 'none';
  const sPop = document.getElementById('scorePopover');
  if(sPop) sPop.style.display = 'none';
});

/* ══ 6. 분반 / 합반 모달 ══ */
let curRuleSId = null;
let curRuleType = 'split';
let ruleTargetCandidates = [];   // 모달을 연 시점의 상대 후보 학생 객체
let ruleTargetSelectedId = '';

function normalizeRuleSearch(str){
  return String(str == null ? '' : str).toLowerCase().replace(/\s+/g, '');
}

function ruleTargetMatches(t, qRaw){
  const q = normalizeRuleSearch(qRaw);
  if(!q) return true;
  const nameNorm = normalizeRuleSearch(t.name);
  if(nameNorm.includes(q)) return true;
  const tokens = String(qRaw == null ? '' : qRaw).trim().toLowerCase().split(/\s+/).filter(Boolean);
  const clsMatches = (tok) => {
    const m = tok.match(/^(\d{1,2})반?$/);
    return !!m && Number(m[1]) === Number(t.g3Class);
  };
  if(tokens.length > 1) return tokens.every(tok => nameNorm.includes(tok) || clsMatches(tok));
  return clsMatches(q);
}

function ruleTargetBadgeHtml(t){
  const sameField = curRuleType === 'split' ? 'splitWith' : 'joinWith';
  const otherField = curRuleType === 'split' ? 'joinWith' : 'splitWith';
  if((t[sameField] || []).includes(curRuleSId)){
    return `<span class="rt-badge done">이미 ${curRuleType === 'split' ? '분반' : '합반'}</span>`;
  }
  if((t[otherField] || []).includes(curRuleSId)){
    return `<span class="rt-badge other">${curRuleType === 'split' ? '합반' : '분반'} 있음</span>`;
  }
  return '';
}

function ruleTargetCandidateText(t){
  return `${t.g3Class}반 ${t.name || '미정'}${t.gender ? ' (' + t.gender + ')' : ''}`;
}

function updateRuleTargetMeta(matchCount){
  const countEl = document.getElementById('ruleTargetCount');
  const pickedEl = document.getElementById('ruleTargetPicked');
  const searchEl = document.getElementById('ruleTargetSearch');
  const q = normalizeRuleSearch(searchEl ? searchEl.value : '');
  if(countEl) countEl.textContent = q ? `검색 결과 ${matchCount}명` : `전체 ${matchCount}명`;
  if(pickedEl){
    const picked = ruleTargetCandidates.find(t => t.id === ruleTargetSelectedId);
    pickedEl.textContent = picked ? `선택: ${ruleTargetCandidateText(picked)}` : '아직 선택 전';
  }
}

function renderRuleTargetList(){
  const listEl = document.getElementById('ruleTargetList');
  if(!listEl) return;
  const input = document.getElementById('ruleTargetSearch');
  const qRaw = input ? input.value : '';
  const matches = ruleTargetCandidates.filter(t => ruleTargetMatches(t, qRaw));
  updateRuleTargetMeta(matches.length);
  if(!matches.length){
    listEl.innerHTML = `<div class="rule-target-empty">🔍 검색 결과가 없습니다.<br><span>이름 일부 또는 반 번호(예: 3반)로 다시 검색해 보세요.</span></div>`;
    return;
  }
  listEl.innerHTML = matches.map(t => {
    const on = t.id === ruleTargetSelectedId;
    return `<button type="button" class="rule-target-item${on ? ' selected' : ''}" data-id="${esc(t.id)}" role="option" aria-selected="${on ? 'true' : 'false'}" onclick="selectRuleTarget(this.dataset.id)">
      <span class="rt-cls">${t.g3Class}반</span>
      <span class="rt-name">${esc(t.name)}</span>
      <span class="rt-gender">${esc(t.gender || '')}</span>
      <span class="rt-right">${ruleTargetBadgeHtml(t)}<span class="rt-check">✓ 선택</span></span>
    </button>`;
  }).join('');
}

function selectRuleTarget(id){
  const sel = document.getElementById('ruleTargetSelect');
  if(!sel || !ruleTargetCandidates.some(t => t.id === id)) return;
  sel.value = id;
  ruleTargetSelectedId = id;
  document.querySelectorAll('#ruleTargetList .rule-target-item').forEach(el => {
    const on = el.dataset.id === id;
    el.classList.toggle('selected', on);
    el.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  const picked = ruleTargetCandidates.find(t => t.id === id);
  const pickedEl = document.getElementById('ruleTargetPicked');
  if(pickedEl && picked) pickedEl.textContent = `선택: ${ruleTargetCandidateText(picked)}`;
}

function handleRuleTargetSearchKey(e){
  if(e.key === 'Escape'){ closeRuleModal(); return; }
  if(e.key === 'Enter'){
    e.preventDefault();
    const matches = ruleTargetCandidates.filter(t => ruleTargetMatches(t, e.currentTarget.value));
    if(matches.length === 1) selectRuleTarget(matches[0].id);
  }
}

function openRuleModal(sId, type){
  curRuleSId = sId;
  curRuleType = type;
  const s = findStudentById(sId);
  if(!s) return;
  document.getElementById('ruleModalTitle').textContent = type === 'split' ? `✂️ [${s.name}] 학생의 분반(분리) 상대 지정` : `🤝 [${s.name}] 학생의 합반(동반) 상대 지정`;
  document.getElementById('ruleModalSub').textContent = type === 'split' ?
    '지정한 학생과는 신학년 배정 시 무조건 다른 반으로 분리되며, 드래그 교체 시에도 실시간 경고가 뜹니다.' :
    '지정한 학생과는 신학년 배정 시 무조건 같은 반으로 배정됩니다.';

  // 후보: 이름이 있는 다른 학생 전원 (본인 제외)
  ruleTargetCandidates = [];
  for(let c=1; c<=NUM_G3; c++){
    (g3Data[c] || []).forEach(t => {
      if(t.id !== sId && t.name && t.name.trim()){
        if(!t.g3Class) t.g3Class = c;
        ruleTargetCandidates.push(t);
      }
    });
  }

  // 기존 드롭다운은 숨김 상태로 값 동기화용 유지 (saveRuleModal 호환)
  const sel = document.getElementById('ruleTargetSelect');
  sel.innerHTML = '<option value="">-- 학생을 선택하세요 --</option>';
  ruleTargetCandidates.forEach(t => {
    const opt = document.createElement('option');
    opt.value = t.id;
    opt.textContent = `${t.g3Class}반 - ${t.name} (${t.gender})`;
    sel.appendChild(opt);
  });
  sel.value = '';
  ruleTargetSelectedId = '';

  const searchEl = document.getElementById('ruleTargetSearch');
  searchEl.value = '';
  document.getElementById('ruleModal').style.display = 'flex';
  renderRuleTargetList();
  const listEl = document.getElementById('ruleTargetList');
  if(listEl) listEl.scrollTop = 0;

  // PC에서는 검색창 자동 포커스, 모바일에서는 키보드가 갑자기 올라오지 않게 포커스하지 않음
  const finePointer = !!(window.matchMedia && window.matchMedia('(pointer: fine)').matches);
  if(finePointer && window.innerWidth >= 768){
    setTimeout(() => {
      if(document.getElementById('ruleModal').style.display !== 'none'){
        try{ searchEl.focus(); }catch(e){}
      }
    }, 30);
  } else {
    try{ searchEl.blur(); }catch(e){}
  }
}

function closeRuleModal(){
  document.getElementById('ruleModal').style.display = 'none';
}

function saveRuleModal(){
  const targetId = document.getElementById('ruleTargetSelect').value;
  if(!targetId){ showToast('상대 학생을 선택해 주세요.'); return; }

  const s1 = findStudentById(curRuleSId);
  const s2 = findStudentById(targetId);
  if(!s1 || !s2) return;

  const field = curRuleType === 'split' ? 'splitWith' : 'joinWith';
  const other = curRuleType === 'split' ? 'joinWith' : 'splitWith';
  if((s1[other] || []).includes(targetId)){
    showToast(`⚠️ 두 학생에게 이미 ${curRuleType === 'split' ? '합반' : '분반'} 규칙이 있습니다. 먼저 그 규칙을 지워 주세요.`, 3500);
    return;
  }
  s1[field] = s1[field] || [];
  s2[field] = s2[field] || [];

  if(!s1[field].includes(targetId)) s1[field].push(targetId);
  if(!s2[field].includes(curRuleSId)) s2[field].push(curRuleSId);

  closeRuleModal();
  renderStudentList();
  autoSaveLocal(curClass);
  if(s2.g3Class && s2.g3Class !== curClass) scheduleCloudSaveClass(s2.g3Class);
}

function removeRule(sId, tId, type){
  const s1 = findStudentById(sId);
  const s2 = findStudentById(tId);
  const field = type === 'split' ? 'splitWith' : 'joinWith';
  if(s1 && s1[field]) s1[field] = s1[field].filter(x => x !== tId);
  if(s2 && s2[field]) s2[field] = s2[field].filter(x => x !== sId);
  renderStudentList();
  autoSaveLocal(curClass);
  if(s2 && s2.g3Class && s2.g3Class !== curClass) scheduleCloudSaveClass(s2.g3Class);
}

/* ══ 7. 메모 모달 ══ */
let curMemoSId = null;
function openMemoModal(sId){
  curMemoSId = sId;
  document.getElementById('memoInput').value = '';
  document.getElementById('memoModal').style.display = 'flex';
}
function closeMemoModal(){
  document.getElementById('memoModal').style.display = 'none';
}
function saveMemoModal(){
  const val = document.getElementById('memoInput').value.trim();
  if(val && curMemoSId){
    const s = findStudentById(curMemoSId);
    if(s){
      s.memos = s.memos || [];
      s.memos.push(val);
      renderStudentList();
      autoSaveLocal();
    }
  }
  closeMemoModal();
}
function removeMemo(sId, idx){
  const s = findStudentById(sId);
  if(s && s.memos){
    s.memos.splice(idx, 1);
    renderStudentList();
    autoSaveLocal();
  }
}

/* ══ 8. 명렬표 일괄 붙여넣기 ══ */
function openPasteModal(){
  document.getElementById('pasteModalClass').textContent = `${curClass}반`;
  document.getElementById('pasteInput').value = '';
  document.getElementById('pasteModal').style.display = 'flex';
}
function closePasteModal(){
  document.getElementById('pasteModal').style.display = 'none';
}
function applyPastedStudents(){
  const text = document.getElementById('pasteInput').value.trim();
  if(!text) return;

  const list = g3Data[curClass];
  let added = 0;
  text.split('\n').forEach(line => {
    const raw = line.trim();
    if(!raw) return;
    const m = raw.match(/^(\d+)[.\s]+(.*)$/);
    const wantNum = m ? Number(m[1]) : 0;
    const tokens = (m ? m[2] : raw).split(/[\s,]+/).filter(Boolean);
    if(!tokens.length) return;
    const isBlank = s => !(s.name && s.name.trim());
    // 적힌 번호의 빈 칸 → 첫 빈 칸 → 새 번호 순서로 채운다
    let slot = list.find(s => wantNum && s.num === wantNum && isBlank(s)) || list.find(isBlank);
    if(!slot){ addRosterSlot(); slot = list[list.length - 1]; }
    slot.name = tokens[0];
    slot.gender = ['여', '여자', 'F', 'f'].includes(tokens[1]) ? '여' : '남';
    added++;
  });

  closePasteModal();
  renderStudentList();
  renderG3Tabs();
  autoSaveLocal();
  showToast(`${added}명의 학생이 추가되었습니다.`);
}

/* ══ 9. 가상 샘플 데이터 채우기 (264명 리얼 초등 데이터) ══ */
const K_NAMES = [
  "김민성", "이서현", "박다미", "최서윤", "정정원", "강서온", "조하정", "윤민혁", "장보성", "임제윤",
  "한수환", "오서경", "서수민", "신시아", "권주찬", "황지한", "송태오", "안택윤", "홍한결", "유주안",
  "전보경", "고민재", "문채성", "양시원", "손지예", "배유준", "백지민", "허윤슬", "남윤찬", "심도윤",
  "김도현", "이예진", "박시우", "최지우", "정하은", "강준서", "조수빈", "윤지후", "장서아", "임현우",
  "한채원", "오은우", "서아인", "신건우", "권소율", "황도윤", "송유나", "안지호", "홍서연", "유승현",
  "전하윤", "고은찬", "문서진", "양지민", "손우진", "배수아", "백민준", "허지안", "남시현", "심예준",
  "김유진", "이준혁", "박서영", "최민재", "정다은", "강태윤", "조아영", "윤재원", "장하린", "임성민",
  "한지율", "오승우", "서예은", "신태양", "권나연", "황주원", "송지유", "안현준", "홍수연", "유도경",
  "전민서", "고재현", "문지혜", "양준호", "손가은", "배시훈", "백서우", "허민기", "남예린", "심지환",
  "김하람", "이윤서", "박건희", "최수진", "정우빈", "강다희", "조현서", "윤성준", "장예서", "임동현"
];

function fillMockData(){
  showConfirm('11개 반 전체에 테스트용 가상 학생 264명을 채울까요?<br>(기존 입력 내용은 대체됩니다)', () => {
    doFillMockData();
  });
}

function doFillMockData(){
  let globalId = 1000;
  for(let c=1; c<=NUM_G3; c++){
    g3Data[c] = [];
    const count = 24;
    for(let i=1; i<=count; i++){
      globalId++;
      const id = 's_' + globalId;
      const gender = i <= 12 ? '남' : '여';
      const name = K_NAMES[(globalId) % K_NAMES.length];

      const agg = (i === 1) ? 3 : (i === 5 ? 2 : (i === 11 ? 1 : 0));
      const life = (i === 2) ? 3 : (i === 7 ? 2 : (i === 13 ? 1 : 0));
      const study = (i === 3) ? 2 : (i === 9 ? 1 : 0);
      const isSpec = (c % 3 === 0 && i === 4);
      const isModel = (i === 8 || i === 18);
      const isParent = (i === 14);
      const isTrans = (i === count);

      g3Data[c].push({
        id, num: i, name, gender, g3Class: c,
        life, agg, study, isSpec, isModel, isParent, isTrans,
        splitWith: [], joinWith: [], memos: []
      });
    }
  }

  // 분반 규칙 3쌍
  const s1 = g3Data[1][0], s2 = g3Data[2][7];
  s1.splitWith.push(s2.id); s2.splitWith.push(s1.id);

  const s3 = g3Data[3][2], s4 = g3Data[5][6];
  s3.splitWith.push(s4.id); s4.splitWith.push(s3.id);

  // 쌍둥이 합반 1쌍 (신윤슬 & 신윤찬)
  const tw1 = g3Data[10][10], tw2 = g3Data[10][11];
  tw1.name = "신윤슬"; tw1.gender = "여";
  tw2.name = "신윤찬"; tw2.gender = "남";
  tw1.joinWith.push(tw2.id); tw2.joinWith.push(tw1.id);

  for(let c=1; c<=NUM_G3; c++) ensureClassSlots(c);
  step1SubMode = 'evaluate';
  step1SubModeUserPicked = true;
  step1SubModeAutoClass = curClass;
  renderG3Tabs();
  renderStudentList();
  autoSaveLocal(curClass);
  showToast('가상 학생 264명 및 실제 특성 생성이 완료되었습니다!');
}

