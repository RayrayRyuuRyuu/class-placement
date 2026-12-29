/* ══ 10. 자동 반배정 알고리즘 ══ */
function startAssignmentFlow(){
  const all = getAllStudents();
  if(all.length === 0){
    showToast('입력된 학생이 없습니다. 이름을 먼저 입력하거나 샘플 데이터를 채워주세요!');
    return;
  }
  runAutoAssign();
  goStep(2);
  showToast(`총 ${all.length}명 반편성이 완료되었습니다!`);
}

function getAllStudents(){
  const list = [];
  for(let c=1; c<=NUM_G3; c++){
    (g3Data[c] || []).forEach(s => {
      if(s.name && s.name.trim().length > 0){
        list.push(s);
      }
    });
  }
  return list;
}


function confirmAndRunAutoAssign(){
  swapRecSource = null;
  rebuildBoard();
  const all = getAllStudents();
  if(all.length === 0){
    showToast('입력된 학생이 없습니다. [1. 현재]에서 이름을 먼저 입력해 주세요!');
    return;
  }
  const hasExisting = hasExistingBoard();
  if(hasExisting){
    const msg = '⚠️ 이미 배정된 반이 있습니다!\n다시 자동 배정하면 지금까지 수동으로 바꾼 내용이 모두 초기화됩니다.\n정말 다시 배정할까요?';
    if(!window.confirm(msg)){ renderBoard(); return; }
    runAutoAssign(true);
  } else {
    runAutoAssign(true);
  }
}

// 이미 배정된 학생이 한 명이라도 있는지 (있으면 큰 자동배정 버튼은 숨기고 맨 아래 작은 '다시 배정'만 둔다)
function hasExistingBoard(){
  return G4_SYMBOLS.some(sym => (g4Data[sym] || []).some(s => s && s.name && String(s.name).trim().length > 0));
}

// 2. 반배정 상단 자동배정 버튼 · 맨 아래 '다시 배정' 표시를 배정 상태에 맞춘다
function syncBoardAutoAssignUi(){
  const has = hasExistingBoard();
  const top = document.getElementById('boardAutoAssignWrap');
  if(top) top.style.display = has ? 'none' : 'flex';
  const foot = document.getElementById('reassignFoot');
  if(foot) foot.style.display = has ? 'block' : 'none';
}

function runAutoAssign(notify = false){
  G4_SYMBOLS.forEach(s => g4Data[s] = []);
  const all = getAllStudents();

  const activeStudents = all.filter(s => !s.isTrans);
  const transStudents = all.filter(s => s.isTrans);

  const activeM = activeStudents.filter(s => s.gender === '남');
  const activeF = activeStudents.filter(s => s.gender === '여');

  distributeGroup(activeM, '남');
  distributeGroup(activeF, '여');

  // 전출예정자 분산
  transStudents.forEach((ts, idx) => {
    const sym = G4_SYMBOLS[idx % NUM_G4];
    g4Data[sym].push(ts);
  });

  optimizeAssignment();
  commitBoard(true);

  if(notify){
    renderBoard();
    const n = getConflicts().length;
    showToast(n ? `⚠️ 배정은 끝났지만 함께 지킬 수 없는 규칙이 ${n}건 있습니다. 붉은 카드를 확인해 주세요.` : '반편성 최적화 재배정이 완료되었습니다!', n ? 5000 : 3000);
  }
}

// 배정 뒤에 추가된 학생만, 기존 배정은 그대로 두고 빈자리가 맞는 반에 넣는다
function assignUnassignedStudents(){
  rebuildBoard();
  const rest = getUnassignedStudents();
  if(!rest.length) return;
  distributeGroup(rest.filter(s => !s.isTrans && s.gender === '남'), '남');
  distributeGroup(rest.filter(s => !s.isTrans && s.gender === '여'), '여');
  rest.filter(s => s.isTrans).forEach(s => {
    const sym = G4_SYMBOLS.slice().sort((a, b) => g4Data[a].filter(x => x.isTrans).length - g4Data[b].filter(x => x.isTrans).length)[0];
    g4Data[sym].push(s);
  });
  commitBoard();
  renderBoard();
  showToast(`미배정 학생 ${rest.length}명을 배정했습니다.`);
}

function distributeGroup(list, gender){
  const sorted = list.slice().sort((a, b) => {
    if(a.isSpec !== b.isSpec) return a.isSpec ? -1 : 1;
    if(a.agg !== b.agg) return b.agg - a.agg;
    if(a.isModel !== b.isModel) return a.isModel ? -1 : 1;
    const diff = calcStudentScore(b) - calcStudentScore(a);
    if(diff !== 0) return diff;
    // 부담점수가 같으면 기본 단계가 높은(우수한) 학생부터 먼저 배치해 단계별로 골고루 섞이게 한다
    return getBaseLevel(b) - getBaseLevel(a);
  });

  sorted.forEach(student => {
    // 1. 해당 이전 반 & 해당 성별 학생이 아직 0명인 반 우선 탐색 (남1·여1 완벽 보장)
    const zeroClasses = G4_SYMBOLS.filter(sym => {
      return g4Data[sym].filter(s => s.g3Class === student.g3Class && s.gender === gender && !s.isTrans).length === 0;
    });

    const hasRule = (student.splitWith || []).length || (student.joinWith || []).length;
    const candidateClasses = (zeroClasses.length > 0 && !hasRule) ? zeroClasses : G4_SYMBOLS;

    let bestSym = candidateClasses[0];
    let bestScore = Infinity;

    candidateClasses.forEach(sym => {
      const curList = g4Data[sym];
      const gCount = curList.filter(s => s.gender === gender && !s.isTrans).length;
      const sameOldCount = curList.filter(s => s.g3Class === student.g3Class && !s.isTrans).length;
      const loadScore = curList.reduce((acc, s) => acc + calcStudentScore(s), 0);
      const aggCount = curList.filter(s => (s.agg || 0) >= 2).length;
      // 모범생은 성별(남 모범·여 모범)별로 따로 고르게 나누도록 같은 성별 모범생 수를 센다
      const modelCount = curList.filter(s => s.isModel && s.gender === gender && !s.isTrans).length;
      const studentScore = calcStudentScore(student);
      const baseVal = getBaseLevel(student);
      // 같은 기본 단계(1~5) 학생이 한 반에 몰리지 않게, 그리고 반별 단계 합계도 비슷해지게
      const sameBaseCount = baseVal > 0 ? curList.filter(x => !x.isTrans && getBaseLevel(x) === baseVal).length : 0;
      const baseSum = curList.reduce((acc, x) => acc + (x.isTrans ? 0 : getBaseLevel(x)), 0);

      // 동명이인 및 뒷이름(성씨 제외) 동일 학생 방지
      const hasSameName = curList.some(x => !x.isTrans && isSameNameConflict(student, x));

      let cost = (gCount * 1000) + (sameOldCount * 600);
      // 모범생(부담점수 0점)은 부담점수가 높은 반에 우선 배치해 그 반 분위기를 눌러 준다
      // (모범생이면서 부담점수가 있는 드문 경우는 기존처럼 부담점수 낮은 반 우선 유지)
      if(student.isModel && studentScore === 0) cost += (-loadScore * 2);
      else cost += (loadScore * 3);
      // 분반 상대가 있는 반은 피하고, 합반 짝이 있는 반을 우선
      if(curList.some(x => (student.splitWith || []).includes(x.id))) cost += 1000000;
      if(curList.some(x => (student.joinWith || []).includes(x.id))) cost -= 1000000;
      if(hasSameName) cost += 200000; // 성씨 달라도 이름 같으면 절대 같은 반 배정 금지!

      // 기본 단계(1~5) 균등 분산: 같은 단계가 몰린 반은 피하고, 단계 합계가 적은 반을 우선
      if(baseVal > 0){
        cost += 260 * sameBaseCount;
        cost += 8 * baseSum;
      }

      if(student.agg >= 2 && aggCount > 0) cost += 300 * aggCount;
      if(student.isModel) cost += 800 * modelCount; // 남 모범·여 모범 각각 반별 1명 차이 이내로 균등 분산 (같은 3학년 반 600보다 우선)

      if(cost < bestScore){
        bestScore = cost;
        bestSym = sym;
      }
    });

    g4Data[bestSym].push(student);
  });
}

/* 최적화: 규칙(합반·분반·동명이인)을 가장 먼저 지키면서
   인원·성비·이전 반·부담점수·모범·공격성·기본 단계를 고르게 맞춘다. (같은 자료면 항상 같은 결과) */
function optimizeAssignment(){
  const K = NUM_G4;
  const st = [], at = [];
  G4_SYMBOLS.forEach((sym, c) => g4Data[sym].forEach(s => { st.push(s); at.push(c); }));
  const N = st.length;
  if(N < 2) return;
  const idx = new Map(st.map((s, i) => [s.id, i]));
  const link = f => {
    const adj = st.map(() => new Set());
    st.forEach((s, i) => (s[f] || []).forEach(id => { const j = idx.get(id); if(j !== undefined && j !== i){ adj[i].add(j); adj[j].add(i); } }));
    return adj.map(x => [...x]);
  };
  const joins = link('joinWith'), splits = link('splitWith');

  // 합반으로 이어진 학생은 한 묶음으로 움직인다
  const group = [];
  st.forEach((_, i) => {
    if(group[i]) return;
    const g = [i];
    group[i] = g;
    for(let q = 0; q < g.length; q++) joins[g[q]].forEach(j => { if(!group[j]){ group[j] = g; g.push(j); } });
  });

  const HARD = 1e6, NAME = 2e5;
  // 학생별로 [항목 번호, 값, 가중치] — 반별 합계의 제곱합이 작을수록 고르게 나뉜 것
  const feat = st.map(s => {
    if(s.isTrans) return [[0, 1, 300]];
    const g = s.gender === '남' ? 0 : 1, score = calcStudentScore(s), base = getBaseLevel(s);
    const f = [[1, 1, 1500], [2 + g, 1, 1500], [10 + s.g3Class * 3 + g, 1, 700], [10 + s.g3Class * 3 + 2, 1, 150]];
    const load = score || (s.isModel ? -1 : 0);   // 모범생은 부담이 큰 반 쪽으로
    if(load) f.push([4, load, 14]);
    if((s.agg || 0) >= 2) f.push([5, 1, 500]);
    if(s.isModel){ f.push([6, 1, 900]); f.push([56 + g, 1, 900]); }   // 총 모범 + 남 모범·여 모범 각각 균등 분산
    if(s.isSpec) f.push([7, 1, 700]);
    if(base){ f.push([8, base, 4]); f.push([50 + base, 1, 130]); }
    return f;
  });
  const sum = Array.from({ length: K }, () => new Float64Array(64));
  const names = Array.from({ length: K }, () => new Map());
  const nameKey = st.map(s => s.isTrans ? '' : getGivenName(s.name));
  st.forEach((_, i) => {
    feat[i].forEach(([k, v]) => { sum[at[i]][k] += v; });
    if(nameKey[i]) names[at[i]].set(nameKey[i], (names[at[i]].get(nameKey[i]) || 0) + 1);
  });

  function move(i, b){
    const a = at[i];
    if(a === b) return 0;
    let d = 0;
    for(const [k, v, w] of feat[i]){
      d += w * v * 2 * (v + sum[b][k] - sum[a][k]);
      sum[a][k] -= v; sum[b][k] += v;
    }
    const n = nameKey[i];
    if(n){
      const na = names[a].get(n) - 1, nb = names[b].get(n) || 0;
      d += NAME * (nb - na);
      names[a].set(n, na); names[b].set(n, nb + 1);
    }
    for(const j of joins[i]) d += HARD * ((at[j] === a ? 1 : 0) - (at[j] === b ? 1 : 0));
    for(const j of splits[i]) d += HARD * ((at[j] === b ? 1 : 0) - (at[j] === a ? 1 : 0));
    at[i] = b;
    return d;
  }

  let seed = 20270301;
  const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = n => Math.floor(rnd() * n);

  const ITER = 120000, T0 = 4000, T1 = 20;
  let cost = 0, best = 0, bestAt = at.slice();
  for(let it = 0; it < ITER; it++){
    const T = T0 * Math.pow(T1 / T0, it / ITER);
    const i = pick(N), b = pick(K);
    const undo = [];
    let d = 0;
    const go = (x, c) => { undo.push([x, at[x]]); d += move(x, c); };
    const g = group[i], oneWay = rnd() < 0.15;
    for(const m of g){
      const a = at[m];
      if(a === b) continue;
      go(m, b);
      if(oneWay) continue;
      for(let tries = 0; tries < 60; tries++){       // 같은 성별 학생을 대신 보내 인원을 유지
        const j = pick(N);
        if(at[j] === b && group[j] !== g && group[j].length === 1 && st[j].gender === st[m].gender && !!st[j].isTrans === !!st[m].isTrans){ go(j, a); break; }
      }
    }
    if(!undo.length) continue;
    if(d <= 0 || rnd() < Math.exp(-d / T)){
      cost += d;
      if(cost < best - 1e-6){ best = cost; bestAt = at.slice(); }
    } else {
      for(let u = undo.length - 1; u >= 0; u--) move(undo[u][0], undo[u][1]);
    }
  }
  G4_SYMBOLS.forEach(sym => g4Data[sym] = []);
  st.forEach((s, i) => g4Data[G4_SYMBOLS[bestAt[i]]].push(s));
}

const DOUBLE_SURNAMES = ['남궁','황보','제갈','사공','선우','서문','독고','동방','어금','망절'];
function getGivenName(fullName){
  const n = (fullName || '').trim();
  if(n.length <= 1) return n;
  if(n.length >= 3 && DOUBLE_SURNAMES.some(s => n.startsWith(s))) return n.slice(2);
  return n.slice(1);
}
function isSameNameConflict(a, b){
  if(!a.name || !b.name) return false;
  if(a.name === b.name) return true;
  const gA = getGivenName(a.name);
  const gB = getGivenName(b.name);
  return gA.length >= 1 && gA === gB;
}

function canSwap(s1, s2, c1, c2){
  const has1 = g4Data[c2].some(other => other.id !== s2.id && ((s1.splitWith || []).includes(other.id) || isSameNameConflict(s1, other)));
  const has2 = g4Data[c1].some(other => other.id !== s1.id && ((s2.splitWith || []).includes(other.id) || isSameNameConflict(s2, other)));
  if(has1 || has2) return false;

  // 원적 성별 균형 엄격 유지: 남0 또는 여0이 생기지 않도록 보호
  if(s1.g3Class !== s2.g3Class){
    const c1Remain = g4Data[c1].filter(x => x.g3Class === s1.g3Class && x.gender === s1.gender && x.id !== s1.id && !x.isTrans).length;
    if(c1Remain === 0) return false;

    const c2Remain = g4Data[c2].filter(x => x.g3Class === s2.g3Class && x.gender === s2.gender && x.id !== s2.id && !x.isTrans).length;
    if(c2Remain === 0) return false;

    const c2New = g4Data[c2].filter(x => x.g3Class === s1.g3Class && x.gender === s1.gender && x.id !== s2.id && !x.isTrans).length + 1;
    if(c2New > 2) return false;

    const c1New = g4Data[c1].filter(x => x.g3Class === s2.g3Class && x.gender === s2.gender && x.id !== s1.id && !x.isTrans).length + 1;
    if(c1New > 2) return false;
  }

  return true;
}

function executeSwap(s1, s2, c1, c2){
  g4Data[c1] = g4Data[c1].filter(x => x.id !== s1.id);
  g4Data[c2] = g4Data[c2].filter(x => x.id !== s2.id);
  g4Data[c1].push(s2);
  g4Data[c2].push(s1);
}

/* ══ 12-b. 맞교환 추천 모드 (⇄) ══ */
let swapRecSource = null;          // '바꿀 학생' id (null이면 모드 꺼짐)
let moveSource = null;             // 한 방향 이동(→) 대상 학생 id (대상 선택 모달이 열려 있을 때)
let swapRecSet = new Set();        // 초록색 추천 학생 id
let swapRecNearSet = new Set();    // 맞교환은 가능하지만 모범 여부가 다른 근접 후보
let lastAutoSwapAt = 0;            // 모바일 터치 직후 click 중복 처리 방지
let lastCardTouchAt = 0;           // 카드 터치 직후 브라우저 합성 click 무시용
let lastBoardScrollAt = 0;         // 보드 스크롤 직후 우발 탭(카드 선택·교환) 무시용
if(typeof window !== 'undefined'){
  window.addEventListener('scroll', () => { lastBoardScrollAt = Date.now(); }, { capture: true, passive: true });
}

// 한 학생이 다른 반 학생과 맞교환해도 되는지 (성별·점수·규칙)
function isSwapRecCandidate(src, cand, c1, c2){
  if(!src || !cand) return false;
  if(src.id === cand.id) return false;
  if(src.isTrans || cand.isTrans) return false;
  if((src.joinWith || []).length || (cand.joinWith || []).length) return false;
  if(cand.gender !== src.gender) return false;
  if(Math.abs(calcStudentScore(src) - calcStudentScore(cand)) > 1) return false;
  if(!c1 || !c2 || c1 === c2) return false;
  return canSwap(src, cand, c1, c2);
}

// {green: 바로 바꿀 수 있는 초록 추천, near: 모범 여부만 다른 후보}
function getSwapRecommendations(src){
  const green = [], near = [];
  if(!src) return { green, near };
  const c1 = findG4ClassOf(src.id);
  if(!c1) return { green, near };
  const passed = [];
  G4_SYMBOLS.forEach(sym => {
    if(sym === c1) return;
    (g4Data[sym] || []).forEach(cand => {
      if(isSwapRecCandidate(src, cand, c1, sym)) passed.push(cand);
    });
  });
  // 모범생은 모범생끼리(같은 isModel 여부) 우선, 그런 후보가 없으면 점수·성별 기준으로 추천
  const sameModel = passed.filter(c => !!c.isModel === !!src.isModel);
  if(sameModel.length){
    sameModel.forEach(c => green.push(c));
    passed.filter(c => !!c.isModel !== !!src.isModel).forEach(c => near.push(c));
  } else {
    passed.forEach(c => green.push(c));
  }
  green.sort((a, b) => Math.abs(calcStudentScore(src) - calcStudentScore(a)) - Math.abs(calcStudentScore(src) - calcStudentScore(b)) || a.name.localeCompare(b.name, 'ko'));
  return { green, near };
}

function refreshSwapRecState(){
  swapRecSet = new Set();
  swapRecNearSet = new Set();
  if(!swapRecSource) return;
  const src = findStudentById(swapRecSource);
  if(!src){ swapRecSource = null; return; }
  const rec = getSwapRecommendations(src);
  rec.green.forEach(c => swapRecSet.add(c.id));
  rec.near.forEach(c => swapRecNearSet.add(c.id));
}

function startSwapRecommend(ev, sId){
  if(ev){ ev.preventDefault(); ev.stopPropagation(); }
  const s = findStudentById(sId);
  if(!s) return;
  if(s.isTrans){ showToast('✈️ 전학 예정 학생은 맞교환 대상이 될 수 없어요.', 2400); return; }
  if((s.joinWith || []).length){ showToast('🤝 쌍둥이 합반 학생은 짝과 함께 움직여야 해서 추천 맞교환에서 빼두었어요.', 2800); return; }
  if(curStep !== 2 || viewMode !== '4th'){ showToast('2. 반배정 보드에서만 맞교환 추천을 쓸 수 있어요.', 2400); return; }
  const pop = document.getElementById('dotPopover');
  if(pop) pop.style.display = 'none';
  tapSwapSource = null;
  swapRecSource = (swapRecSource === sId) ? null : sId;
  // 추천 대상은 다른 반에 있으므로 10개 반 나란히 보기로 전환
  if(swapRecSource && viewLayout !== 'all'){
    viewLayout = 'all';
    viewMode = '4th';
    syncG4ViewButtons();
  }
  renderBoard();
  if(swapRecSource && swapRecSet.size === 0){
    showToast(`[${s.name}] 조건에 맞는 초록 추천 학생이 없어요. 다른 반 학생을 누르면 직접 맞교환할 수 있어요.`, 3600);
  }
}

function cancelSwapRecommend(){
  swapRecSource = null;
  renderBoard();
}

function handleSwapRecCardClick(sId){
  const src = swapRecSource ? findStudentById(swapRecSource) : null;
  if(!src) return;
  if(sId === src.id){ swapRecSource = null; renderBoard(); return; }
  const tgt = findStudentById(sId);
  if(!tgt) return;
  const c1 = findG4ClassOf(src.id);
  const c2 = findG4ClassOf(tgt.id);
  if(!c1 || !c2) return;
  if(c1 === c2){ showToast('같은 반 학생끼리는 바꿀 필요가 없습니다.', 1800); return; }
  if(swapRecSet.has(sId)){ confirmSwapRecommend(sId); return; }
  // 초록 추천이 아닌 학생도 직접 맞교환 가능 — 규칙 충돌·성별이 다를 때만 한 번 더 확인
  manualSwapWithRecSource(sId);
}

// 맞바꾸기 전에 실제 배치로 계산한 경고 목록 (성별 다름 · 분반/합반/동명이인 충돌)
function getSwapWarnings(src, tgt, c1, c2){
  const w = [];
  if(src.gender !== tgt.gender) w.push(`• 성별이 다릅니다 (${src.gender} ↔ ${tgt.gender}) → 두 반의 남녀 성비가 바뀝니다.`);
  const backup1 = g4Data[c1], backup2 = g4Data[c2];
  g4Data[c1] = backup1.filter(x => x.id !== src.id).concat([tgt]);
  g4Data[c2] = backup2.filter(x => x.id !== tgt.id).concat([src]);
  let confs = [];
  try{
    confs = getConflicts().filter(c => [c1, c2].includes(c.c1) || [c1, c2].includes(c.c2));
  } finally {
    g4Data[c1] = backup1; g4Data[c2] = backup2;
  }
  const seen = new Set();
  confs.forEach(c => {
    const key = c.type + '|' + [c.s1.id, c.s2.id].sort().join('|');
    if(seen.has(key)) return;
    seen.add(key);
    if(c.type === 'split') w.push(`• 필수 분리(✂️): ${c.s1.name} · ${c.s2.name} → ${c.c1}반에 함께 배정됩니다.`);
    else if(c.type === 'same-name') w.push(`• 동명이인: ${c.s1.name} · ${c.s2.name} → ${c.c1}반에 함께 배정됩니다.`);
    else if(c.type === 'join') w.push(`• 필수 합반(🤝): ${c.s1.name} · ${c.s2.name} → ${c.c1}반·${c.c2}반으로 나뉩니다.`);
  });
  return w;
}

// 맞교환 전 확인창 — 학생·충돌 경고를 한 번의 confirm에 함께 표시
function confirmSwapDialog(src, tgt, c1, c2){
  const warnings = getSwapWarnings(src, tgt, c1, c2);
  let msg = `🔄 [${c1}반 ${src.name}] ↔ [${c2}반 ${tgt.name}]\n두 학생의 반을 맞교환할까요?`;
  if(warnings.length) msg += `\n\n⚠️ 주의\n` + warnings.join('\n');
  return window.confirm(msg);
}

function manualSwapWithRecSource(targetId){
  const src = swapRecSource ? findStudentById(swapRecSource) : null;
  const tgt = findStudentById(targetId);
  if(!src || !tgt) return;
  const c1 = findG4ClassOf(src.id);
  const c2 = findG4ClassOf(tgt.id);
  if(!c1 || !c2 || c1 === c2) return;
  if(!confirmSwapDialog(src, tgt, c1, c2)) return;
  executeSwap(src, tgt, c1, c2);
  commitBoard();
  swapRecSource = null;
  lastAutoSwapAt = Date.now();
  renderBoard();
  showToast(`${src.name} ↔ ${tgt.name} 맞교환 완료`, 2600);
}

function confirmSwapRecommend(targetId){
  const src = swapRecSource ? findStudentById(swapRecSource) : null;
  const tgt = findStudentById(targetId);
  if(!src || !tgt) return;
  const c1 = findG4ClassOf(src.id);
  const c2 = findG4ClassOf(tgt.id);
  if(!c1 || !c2 || c1 === c2) return;
  if(!isSwapRecCandidate(src, tgt, c1, c2)){
    showToast('이 두 학생은 지금 맞바꿀 수 없어요. (분반·동명이인 규칙)', 2600);
    renderBoard();
    return;
  }
  if(!confirmSwapDialog(src, tgt, c1, c2)) return;
  executeSwap(src, tgt, c1, c2);
  commitBoard();
  swapRecSource = null;
  lastAutoSwapAt = Date.now();
  renderBoard();
  showToast(`${src.name} ↔ ${tgt.name} 맞교환 완료`, 2600);
}

/* ══ 12-c. 한 방향 반이동(→) — 한 학생만 다른 반으로 옮기기 ══ */
function renderMovePicker(){
  const modal = document.getElementById('movePickerModal');
  const body = document.getElementById('movePickerBody');
  if(!modal || !body) return;
  const s = moveSource ? findStudentById(moveSource) : null;
  const cur = s ? findG4ClassOf(s.id) : null;
  if(!s || !cur){ closeMovePicker(); return; }
  const countActive = sym => (g4Data[sym] || []).filter(x => !x.isTrans).length;
  const btns = G4_SYMBOLS.map(sym => {
    const cnt = countActive(sym);
    const isCur = sym === cur;
    return `<button type="button" class="mp-class-btn${isCur ? ' cur' : ''}" ${isCur ? 'disabled' : ''} onclick="pickMoveTarget('${sym}')" title="${isCur ? '현재 담긴 반' : sym + '반으로 이동'}"><span class="mp-sym">${sym}</span><span class="mp-cnt">(${cnt})</span></button>`;
  }).join('');
  body.innerHTML = `
    <div class="mp-student">
      <span class="mp-old">3-${s.g3Class}${s.num ? '-' + s.num : ''}</span>
      <b class="mp-name">${esc(s.name)}</b>
      <span class="mp-cur-tag">현재 ${cur}반</span>
    </div>
    <p class="mp-desc">이 학생 한 명만 옮길 반을 고르세요. <span>(맞교환 없이 한 방향 이동)</span></p>
    <div class="mp-grid">${btns}</div>
    <div class="mp-foot"><button type="button" class="btn" onclick="closeMovePicker()">취소</button></div>
  `;
  modal.style.display = 'flex';
}

function openMovePicker(ev, sId){
  if(ev){ ev.preventDefault(); ev.stopPropagation(); }
  const s = findStudentById(sId);
  if(!s) return;
  if(s.isTrans){ showToast('✈️ 전학 예정 학생은 다른 반으로 이동할 수 없어요.', 2400); return; }
  if(curStep !== 2 || viewMode !== '4th'){ showToast('2. 반배정 보드에서만 반 이동을 할 수 있어요.', 2400); return; }
  const pop = document.getElementById('dotPopover');
  if(pop) pop.style.display = 'none';
  if(swapRecSource || tapSwapSource){ swapRecSource = null; tapSwapSource = null; renderBoard(); }
  moveSource = sId;
  renderMovePicker();
}

function closeMovePicker(){
  moveSource = null;
  const modal = document.getElementById('movePickerModal');
  if(modal) modal.style.display = 'none';
}

// 이동 전에 실제 배치로 계산한 경고 목록 (분반·합반·동명이인 충돌 — 이 학생이 걸린 것만)
function getMoveWarnings(s, srcClass, tgtClass){
  const w = [];
  const backup1 = g4Data[srcClass], backup2 = g4Data[tgtClass];
  g4Data[srcClass] = backup1.filter(x => x.id !== s.id);
  g4Data[tgtClass] = backup2.concat([s]);
  let confs = [];
  try{
    confs = getConflicts().filter(c => c.s1.id === s.id || c.s2.id === s.id);
  } finally {
    g4Data[srcClass] = backup1; g4Data[tgtClass] = backup2;
  }
  const seen = new Set();
  confs.forEach(c => {
    const key = c.type + '|' + [c.s1.id, c.s2.id].sort().join('|');
    if(seen.has(key)) return;
    seen.add(key);
    if(c.type === 'split') w.push(`• 필수 분리(✂️): ${c.s1.name} · ${c.s2.name} → ${c.c1}반에 함께 배정됩니다.`);
    else if(c.type === 'same-name') w.push(`• 동명이인: ${c.s1.name} · ${c.s2.name} → ${c.c1}반에 함께 배정됩니다.`);
    else if(c.type === 'join') w.push(`• 필수 합반(🤝): ${c.s1.name} · ${c.s2.name} → ${c.c1}반·${c.c2}반으로 나뉩니다.`);
  });
  return w;
}

function executeMove(s, srcClass, tgtClass){
  g4Data[srcClass] = g4Data[srcClass].filter(x => x.id !== s.id);
  if(!g4Data[tgtClass].some(x => x.id === s.id)) g4Data[tgtClass].push(s);
}

function pickMoveTarget(tgtClass){
  const s = moveSource ? findStudentById(moveSource) : null;
  if(!s){ closeMovePicker(); return; }
  const srcClass = findG4ClassOf(s.id);
  if(!srcClass){ closeMovePicker(); showToast('이 학생이 어느 반에 있는지 찾을 수 없어요.', 2600); return; }
  if(srcClass === tgtClass) return;
  const countActive = sym => (g4Data[sym] || []).filter(x => !x.isTrans).length;
  const srcBefore = countActive(srcClass), tgtBefore = countActive(tgtClass);
  const warnings = getMoveWarnings(s, srcClass, tgtClass);
  let msg = `➡️ [${srcClass}반 ${s.name}] → [${tgtClass}반]\n이 학생을 ${tgtClass}반으로 이동할까요?\n(${srcClass}반 ${srcBefore}→${srcBefore - 1}명 · ${tgtClass}반 ${tgtBefore}→${tgtBefore + 1}명)`;
  if(warnings.length) msg += `\n\n⚠️ 주의\n` + warnings.join('\n');
  if(!window.confirm(msg)) return;
  closeMovePicker();
  executeMove(s, srcClass, tgtClass);
  commitBoard();
  lastAutoSwapAt = Date.now();
  renderBoard();
  showToast(`${tgtClass}반으로 이동 완료`, 2600);
}

function renderSwapRecBanner(){
  const el = document.getElementById('swapRecBanner');
  if(!el) return;
  const src = swapRecSource ? findStudentById(swapRecSource) : null;
  if(!src){
    el.className = '';
    el.innerHTML = '';
    return;
  }
  const cur = findG4ClassOf(src.id) || '';
  const cnt = swapRecSet.size;
  const nearCnt = swapRecNearSet.size;
  el.innerHTML = `
    <span class="sb-main">⇄ 맞교환 대상 선택: 3-${src.g3Class} ${esc(src.name)} (${src.gender} · 부담 ${calcStudentScore(src)}점)</span>
    <span class="sb-hint">초록 = 추천 · 회색 학생도 눌러서 교환 가능 (확인 후)</span>
    <span class="sb-count">${cur}반 · 추천 ${cnt}명${nearCnt ? ` (모범 여부 다른 후보 ${nearCnt}명)` : ''}</span>
    <button type="button" class="sb-cancel" onclick="cancelSwapRecommend()">취소</button>
  `;
  el.className = 'on';
  const hdr = document.querySelector('header');
  el.style.top = ((hdr ? hdr.offsetHeight : 44) + 6) + 'px';
}

function findG4ClassOf(studentId){
  for(const sym of G4_SYMBOLS){
    if(g4Data[sym].some(s => s.id === studentId)) return sym;
  }
  return null;
}

function getConflicts(){
  const res = [];
  G4_SYMBOLS.forEach(sym => {
    const list = g4Data[sym];
    for(let i=0; i<list.length; i++){
      for(let j=i+1; j<list.length; j++){
        const a = list[i], b = list[j];
        if((a.splitWith || []).includes(b.id) || (b.splitWith || []).includes(a.id)){
          res.push({ type: 'split', c1: sym, s1: a, s2: b });
        }
        if(isSameNameConflict(a, b) && !a.isTrans && !b.isTrans){
          res.push({ type: 'same-name', c1: sym, s1: a, s2: b });
        }
      }
    }
  });
  // 합반인데 서로 다른 반에 있는 짝
  const seen = new Set();
  G4_SYMBOLS.forEach(sym => g4Data[sym].forEach(a => (a.joinWith || []).forEach(id => {
    const c2 = findG4ClassOf(id);
    const key = [a.id, id].sort().join('|');
    if(!c2 || c2 === sym || seen.has(key)) return;
    const partner = findStudentById(id);
    if(!partner) return;
    seen.add(key);
    res.push({ type: 'join', c1: sym, c2: c2, s1: a, s2: partner });
  })));
  return res;
}

/* ══ 11. Step 2: 신학년 협의보드 렌더링 (남자 왼쪽 / 여자 오른쪽 2분할) ══ */
// 보기 방식(나란히·한 반씩·전체 보기·이전 반 기준)에 맞춰 버튼 강조와 탭 표시를 한곳에서 맞춘다
function syncG4ViewButtons(){
  const setActive = (id, on) => { const el = document.getElementById(id); if(el) el.style.background = on ? '#e2e8f0' : '#fff'; };
  const is4 = viewMode === '4th';
  setActive('btnLayoutAll', is4 && viewLayout === 'all');
  setActive('btnLayoutSingle', is4 && viewLayout === 'single');
  setActive('btnView3rd', viewMode === '3rd');
  const ov = document.getElementById('btnG4Overview');
  if(ov){
    const on = is4 && viewLayout === 'overview';
    ov.textContent = on ? '한 반씩 보기' : '전체 보기';
    ov.classList.toggle('on', on);
  }
  const tabs = document.getElementById('g4SingleTabs');
  if(tabs) tabs.style.display = (is4 && viewLayout === 'single') ? 'flex' : 'none';
}

function toggleG4Overview(){
  swapRecSource = null;
  if(viewMode === '4th' && viewLayout === 'overview'){
    viewLayout = 'single';
  } else {
    viewMode = '4th';
    viewLayout = 'overview';
  }
  syncG4ViewButtons();
  if(viewLayout === 'single') renderG4SingleTabs();
  renderBoard();
}

// 전체 보기에서 반 카드를 누르면 그 반만 크게 보기로 전환
function openG4SingleClass(sym){
  curSingleG4 = sym;
  viewMode = '4th';
  viewLayout = 'single';
  swapRecSource = null;
  syncG4ViewButtons();
  renderG4SingleTabs();
  renderBoard();
  const tabs = document.getElementById('g4SingleTabs');
  if(tabs && tabs.scrollIntoView) tabs.scrollIntoView({ block: 'start' });
}

function toggleViewLayout(layout){
  viewLayout = layout;
  viewMode = '4th';
  swapRecSource = null;
  syncG4ViewButtons();
  if(layout === 'single') renderG4SingleTabs();
  renderBoard();
}

function toggleViewMode(mode){
  viewMode = mode;
  if(mode !== '4th') swapRecSource = null;
  syncG4ViewButtons();
  renderBoard();
}

let lastScrolledG4TabSymbol = null;
function renderG4SingleTabs(){
  const wrap = document.getElementById('g4SingleTabs');
  if(!wrap) return;
  const prevScrollLeft = wrap.scrollLeft;
  const tabChanged = (curSingleG4 !== lastScrolledG4TabSymbol);
  wrap.innerHTML = '';
  G4_SYMBOLS.forEach(sym => {
    const list = g4Data[sym] || [];
    const active = list.filter(s => !s.isTrans);
    const tab = document.createElement('div');
    tab.className = 'c-tab' + (sym === curSingleG4 ? ' active' : '');
    tab.setAttribute('data-class', sym);
    tab.onclick = () => { curSingleG4 = sym; renderG4SingleTabs(); renderBoard(); };
    tab.innerHTML = `<span>${sym}반</span><span class="cnt">${active.length}명</span>`;
    wrap.appendChild(tab);
  });
  if(tabChanged){
    lastScrolledG4TabSymbol = curSingleG4;
    requestAnimationFrame(() => scrollActiveClassTabIntoView(wrap));
  } else {
    wrap.scrollLeft = prevScrollLeft;
  }
}

// 반 머리글 요약 칩: 있는 특성만 색 점 + 이름 + 인원으로 표시 (없는 특성은 숨김)
function traitChips(active, modelExtra){
  const defs = [
    ['🔴', '공격', active.filter(s => (s.agg || 0) > 0).length, '#fee2e2', '#b91c1c'],
    ['🟠', '생활', active.filter(s => (s.life || 0) > 0).length, '#ffedd5', '#c2410c'],
    ['🟡', '학습', active.filter(s => (s.study || 0) > 0).length, '#fef9c3', '#a16207'],
    ['🔵', '특수', active.filter(s => s.isSpec).length, '#cffafe', '#0e7490'],
    ['🟣', '학부모', active.filter(s => s.isParent).length, '#ede9fe', '#6d28d9'],
    ['🟢', '모범', active.filter(s => s.isModel).length, '#dcfce7', '#166534'],
  ];
  return defs.filter(d => d[2] > 0).map(([dot, label, n, bg, fg]) =>
    `<span class="metric-chip" style="background:${bg};color:${fg};">${dot}${label} ${n}${modelExtra && label === '모범' ? ` (${modelExtra})` : ''}</span>`
  ).join('\n          ');
}

function buildOriginTableHtml(activeList){
  let hdrs = '<th>반</th>';
  let rowM = '<td class="lbl-m">남</td>';
  let rowF = '<td class="lbl-f">여</td>';
  let rowT = '<td class="lbl-t">총</td>';
  let totM = 0, totF = 0;

  for(let c=1; c<=NUM_G3; c++){
    const m = activeList.filter(s => s.g3Class === c && s.gender === '남').length;
    const f = activeList.filter(s => s.g3Class === c && s.gender === '여').length;
    const t = m + f;
    totM += m; totF += f;
    hdrs += `<th>${c}</th>`;
    rowM += `<td>${m || ''}</td>`;
    rowF += `<td>${f || ''}</td>`;
    rowT += `<td class="${t >= 4 ? 'warn-high' : ''}" style="font-weight:800;">${t || ''}</td>`;
  }
  hdrs += '<th>계</th>';
  rowM += `<td class="lbl-m">${totM}</td>`;
  rowF += `<td class="lbl-f">${totF}</td>`;
  rowT += `<td class="lbl-t">${totM + totF}</td>`;

  return `
    <table class="origin-table">
      <thead><tr>${hdrs}</tr></thead>
      <tbody>
        <tr>${rowM}</tr>
        <tr>${rowF}</tr>
        <tr>${rowT}</tr>
      </tbody>
    </table>
  `;
}

function renderBoard(){
  rebuildBoard();
  syncBoardAutoAssignUi();
  if(viewMode !== '4th' || viewLayout === 'overview') swapRecSource = null;
  refreshSwapRecState();
  renderSummaryBar();
  syncG4ViewButtons();
  const container = document.getElementById('boardCols');
  container.className = 'board-container' + (viewMode === '4th' && viewLayout === 'overview' ? ' ov' : '');
  container.innerHTML = '';
  const conflicts = getConflicts();

  if(viewMode === '3rd'){
    renderSwapRecBanner();
    for(let c=1; c<=NUM_G3; c++){
      const list = namedStudentsOf(c);
      const active = list.filter(s => !s.isTrans);
      const col = document.createElement('div');
      col.className = 'class-col';
      col.innerHTML = `
        <div class="col-hdr">
          <div class="top"><span class="c-name">이전 ${c}반 원적</span><span class="c-count">${active.length}명</span></div>
        </div>
        <div style="padding:8px; display:flex; flex-direction:column; gap:4px;">
          ${active.map(s => {
            const g4Sym = findG4ClassOf(s.id) || '?';
            return `<div class="s-card" style="cursor:default;"><div class="c-top"><div class="name-wrap"><span class="old-badge" style="background:#dbeafe;color:#1d4ed8;display:inline-block;min-width:16px;text-align:center;padding:1px 4px;">${g4Sym}</span><span class="s-name">${esc(s.name)}</span></div><span style="font-size:11px;font-weight:900;color:${s.gender==='남'?'#3b82f6':'#ec4899'}">${s.gender}</span></div></div>`;
          }).join('')}
        </div>
      `;
      container.appendChild(col);
    }
    return;
  }

  if(viewLayout === 'overview'){
    renderOverviewBoard(container, conflicts);
    renderSwapRecBanner();
    return;
  }

  const renderSymbols = (viewLayout === 'single') ? [curSingleG4] : G4_SYMBOLS;

  renderSymbols.forEach(sym => {
    const list = g4Data[sym] || [];
    const active = list.filter(s => !s.isTrans);
    const trans = list.filter(s => s.isTrans);

    const mList = sortStudentList(active.filter(s => s.gender === '남'));
    const fList = sortStudentList(active.filter(s => s.gender === '여'));
    const mTrans = trans.filter(s => s.gender === '남').sort((a,b) => a.name.localeCompare(b.name, 'ko'));
    const fTrans = trans.filter(s => s.gender === '여').sort((a,b) => a.name.localeCompare(b.name, 'ko'));
    const totalLoad = active.reduce((acc, s) => acc + calcStudentScore(s), 0);

    const col = document.createElement('div');
    col.className = 'class-col';

    col.innerHTML = `
      <div class="col-hdr">
        <div class="top">
          <span class="c-name">${sym}반</span>
          <span class="c-count">${active.length}명 (남${mList.length} · 여${fList.length})</span>
        </div>
        <div class="metrics">
          <span class="metric-chip">부담 ${totalLoad}점</span>
          ${traitChips(active)}
        </div>
      </div>

      <!-- 류류님 제안: 남자 왼쪽(연파랑) / 여자 오른쪽(연분홍) 2분할 래인 -->
      <div class="col-gender-split">
        <div class="gender-lane m-lane">
          <div class="lane-title"><span style="font-weight:900;color:#2563eb;">남학생</span><span>${mList.length}명</span></div>
          <div id="lane-m-${sym}" style="display:flex; flex-direction:column; gap:5px;"></div>
        </div>
        <div class="gender-lane f-lane">
          <div class="lane-title"><span style="font-weight:900;color:#db2777;">여학생</span><span>${fList.length}명</span></div>
          <div id="lane-f-${sym}" style="display:flex; flex-direction:column; gap:5px;"></div>
        </div>
      </div>

      <!-- 맨 밑 이전 반별(1~11반) 남/여/총 학생수 분포표 -->
      <div class="origin-table-wrap">
        ${buildOriginTableHtml(active)}
      </div>
    `;

    container.appendChild(col);

    // 카드 채우기 (모범 위 -> 점수순 -> 일반 -> 빈줄 띄우고 전학생 맨 아래)
    const mWrap = col.querySelector(`#lane-m-${sym}`);
    const fWrap = col.querySelector(`#lane-f-${sym}`);

    mList.forEach(s => {
      const isConflict = conflicts.some(c => c.s1.id === s.id || c.s2.id === s.id);
      mWrap.appendChild(createStudentBoardCard(s, sym, isConflict));
    });
    if(mTrans.length > 0){
      const sep = document.createElement('div');
      sep.className = 'trans-lane-sep';
      sep.innerHTML = '✈️ 전학예정';
      mWrap.appendChild(sep);
      mTrans.forEach(s => {
        mWrap.appendChild(createStudentBoardCard(s, sym, false));
      });
    }

    fList.forEach(s => {
      const isConflict = conflicts.some(c => c.s1.id === s.id || c.s2.id === s.id);
      fWrap.appendChild(createStudentBoardCard(s, sym, isConflict));
    });
    if(fTrans.length > 0){
      const sep = document.createElement('div');
      sep.className = 'trans-lane-sep';
      sep.innerHTML = '✈️ 전학예정';
      fWrap.appendChild(sep);
      fTrans.forEach(s => {
        fWrap.appendChild(createStudentBoardCard(s, sym, false));
      });
    }
  });

  renderSwapRecBanner();
}

/* ══ 11-a. 전체 보기: 10개 반을 한눈에 보는 콤팩트 카드 (반 머리글을 누르면 그 반만 크게 보기) ══ */
function renderOverviewBoard(container, conflicts){
  G4_SYMBOLS.forEach(sym => {
    const list = g4Data[sym] || [];
    const active = list.filter(s => !s.isTrans);
    const trans = list.filter(s => s.isTrans);
    const mList = sortStudentList(active.filter(s => s.gender === '남'));
    const fList = sortStudentList(active.filter(s => s.gender === '여'));
    const totalLoad = active.reduce((acc, s) => acc + calcStudentScore(s), 0);
    const modelM = active.filter(s => s.isModel && s.gender === '남').length;
    const modelF = active.filter(s => s.isModel && s.gender === '여').length;
    const nameChip = s => {
      const conf = conflicts.some(c => c.s1.id === s.id || c.s2.id === s.id);
      const cls = 'ov-name' + (s.isModel ? ' model' : '') + (conf ? ' conflict' : '') + (s.isTrans ? ' trans' : '') + (String(s.g3Class) === String(myHomeroomClass) ? ' my-class' : '');
      return `<span class="${cls}">${esc(s.name)}${(s.memos || []).length ? '<span title="메모 있음">📝</span>' : ''}</span>`;
    };
    const lane = (lbl, cls, arr) => `<div class="ov-lane ${cls}"><span class="ov-lane-lbl">${lbl}</span><div class="ov-names">${arr.length ? arr.map(nameChip).join('') : '<span class="ov-none">-</span>'}</div></div>`;

    const col = document.createElement('div');
    col.className = 'class-col ov-col';
    col.innerHTML = `
      <div class="col-hdr ov-hdr" onclick="openG4SingleClass('${sym}')" title="${sym}반 크게 보기">
        <div class="top">
          <span class="c-name">${sym}반</span>
          <span class="c-count">${active.length}명 (남${mList.length}·여${fList.length})<span class="ov-go">›</span></span>
        </div>
        <div class="metrics">
          <span class="metric-chip">부담 ${totalLoad}점</span>
          ${traitChips(active, `남${modelM}·여${modelF}`)}
        </div>
      </div>
      <div class="ov-body">
        ${lane('남 ' + mList.length, 'ov-m', mList)}
        ${lane('여 ' + fList.length, 'ov-f', fList)}
        ${trans.length ? lane('✈️ ' + trans.length, 'ov-t', trans) : ''}
      </div>
    `;
    container.appendChild(col);
  });
}

function createStudentBoardCard(s, curSym, isConflict){
  const isSelected = tapSwapSource && tapSwapSource.studentId === s.id;
  const isRecSource = !!swapRecSource && swapRecSource === s.id;
  const isRecTarget = !!swapRecSource && swapRecSet.has(s.id);
  const isRecDim = !!swapRecSource && !isRecSource && !isRecTarget;
  const canRecommend = !s.isTrans;
  const card = document.createElement('div');
  const genderClass = s.gender === '남' ? 'male' : 'female';
  card.className = `s-card ${genderClass}` + (s.isTrans ? ' is-trans' : '') + (isConflict ? ' conflict' : '') + (isSelected ? ' selected' : '') + (isRecSource ? ' swaprec-src' : '') + (isRecTarget ? ' swaprec-rec' : '') + (isRecDim ? ' swaprec-dim' : '') + (String(s.g3Class) === String(myHomeroomClass) ? ' is-my-class' : '');
  card.draggable = true;
  card.dataset.id = s.id;
  card.dataset.class = curSym;

  // 마우스 드래그 & 드롭 이벤트
  card.ondragstart = (e) => {
    dragSource = { fromClass: curSym, studentId: s.id };
    card.classList.add('selected');
    e.dataTransfer.setData('text/plain', s.id);
  };
  card.ondragover = (e) => {
    e.preventDefault();
    card.classList.add('swap-target');
  };
  card.ondragleave = () => {
    card.classList.remove('swap-target');
  };
  card.ondrop = (e) => {
    e.preventDefault();
    card.classList.remove('swap-target');
    if(dragSource && dragSource.studentId !== s.id){
      handleSwapStudents(dragSource, { toClass: curSym, studentId: s.id });
      dragSource = null;
    }
  };
  card.ondragend = () => {
    card.classList.remove('selected');
    document.querySelectorAll('.s-card').forEach(c => c.classList.remove('swap-target'));
    dragSource = null;
  };

  // 모바일 터치: 누른 채 8px 넘게 웅직이면 스크롤로 보고 탭·길게 누르기·교환을 모두 취소
  // (길게 0.5초 정지 후 누르면 맞교환 추천 모드)
  let touchMoved = false;
  let touchStartX = 0, touchStartY = 0;
  let longPressTimer = null;
  let longPressFired = false;
  card.addEventListener('touchstart', (e) => {
    if(e.target && e.target.closest && e.target.closest('button')) return;   // 카드 안 버튼(→·⇄)은 카드 탭으로 처리하지 않는다
    touchMoved = false;
    longPressFired = false;
    const t0 = e.touches[0];
    touchStartX = t0 ? t0.clientX : 0;
    touchStartY = t0 ? t0.clientY : 0;
    dragSource = { fromClass: curSym, studentId: s.id };
    if(canRecommend && !(s.joinWith || []).length && curStep === 2 && viewMode === '4th'){
      clearTimeout(longPressTimer);
      longPressTimer = setTimeout(() => {
        longPressTimer = null;
        if(touchMoved) return;
        longPressFired = true;
        startSwapRecommend(null, s.id);
      }, 500);
    }
  }, { passive: true });

  card.addEventListener('touchmove', (e) => {
    if(touchMoved) return;
    const touch = e.touches[0];
    if(!touch) return;
    if(Math.abs(touch.clientX - touchStartX) <= 8 && Math.abs(touch.clientY - touchStartY) <= 8) return;
    touchMoved = true;
    if(longPressTimer){ clearTimeout(longPressTimer); longPressTimer = null; }
    dragSource = null;
  }, { passive: true });

  card.addEventListener('touchend', (e) => {
    if(e.target && e.target.closest && e.target.closest('button')) return;   // 카드 안 버튼(→·⇄)은 버튼 click이 처리
    lastCardTouchAt = Date.now();
    if(longPressTimer){ clearTimeout(longPressTimer); longPressTimer = null; }
    if(longPressFired){ longPressFired = false; dragSource = null; return; }
    if(touchMoved){ touchMoved = false; dragSource = null; return; }   // 스크롤 중이었으면 탭 아님
    dragSource = null;
    // 탭 방식 스왑
    handleCardTap(s, curSym);
  }, { passive: true });

  card.addEventListener('touchcancel', () => {
    if(longPressTimer){ clearTimeout(longPressTimer); longPressTimer = null; }
    touchMoved = false;
    longPressFired = false;
    dragSource = null;
  }, { passive: true });

  // PC(마우스) 클릭 스왑 — 터치 직후 브라우저가 보내는 합성 click 중복은 무시
  card.onclick = (e) => {
    if(Date.now() - lastCardTouchAt < 700) return;
    if(!dragSource) handleCardTap(s, curSym);
  };

  // 도트 목록
  const dotsHtml = [];
  if(s.agg > 0) dotsHtml.push(`<span class="dot agg" title="공격성 ${s.agg}등급"></span>`);
  if(s.life > 0) dotsHtml.push(`<span class="dot life" title="생활부진 ${s.life}등급"></span>`);
  if(s.study > 0) dotsHtml.push(`<span class="dot study" title="학습부진 ${s.study}등급"></span>`);
  if(s.isSpec) dotsHtml.push(`<span class="dot spec" title="특수"></span>`);
  if(s.isModel) dotsHtml.push(`<span class="dot model" title="모범"></span>`);
  if(s.isParent) dotsHtml.push(`<span class="dot parent" title="예민"></span>`);

  const chipsHtml = [];
  (s.splitWith || []).forEach(tId => {
    const t = findStudentById(tId);
    if(t) chipsHtml.push(`<span style="background:#ffe4e6;color:#e11d48;font-size:9.5px;padding:1px 3px;border-radius:3px;font-weight:700;">✂️${esc(t.name)}</span>`);
  });
  (s.joinWith || []).forEach(tId => {
    const t = findStudentById(tId);
    if(t) chipsHtml.push(`<span style="background:#dbeafe;color:#1d4ed8;font-size:9.5px;padding:1px 3px;border-radius:3px;font-weight:700;">🤝${esc(t.name)}</span>`);
  });
  (s.memos || []).forEach(m => {
    chipsHtml.push(`<span class="rule-chip memo" style="font-size:9.5px;padding:1px 3px;border-radius:3px;font-weight:700;" onclick="event.stopPropagation()" ontouchend="event.stopPropagation()">📝${esc(m)}</span>`);
  });

  const baseVal = getBaseLevel(s);
  const baseBadge = baseVal > 0
    ? `<span title="기본 단계(높을수록 우수·모범)" style="font-size:10px;font-weight:800;padding:0 4px;border-radius:4px;background:#f1f5f9;color:#334155;border:1px solid #cbd5e1;">${baseVal}단계</span>`
    : '';

  card.innerHTML = `
    <div class="c-top">
      <div class="name-wrap">
        <span class="old-badge">3-${s.g3Class}${s.num ? "-" + s.num : ""}</span>
        <span class="s-name">${esc(s.name)}</span>
      </div>
    </div>
    <div class="c-meta">
      <div class="c-meta-left">
        ${baseBadge}
        <div class="dots" onclick="showDotPopover(event, '${s.id}', '${curSym}')">
          ${dotsHtml.join('')}
        </div>
      </div>
      ${canRecommend ? `<div class="c-meta-acts">
        <button type="button" class="swaprec-btn move-btn" title="한 방향 이동: 이 학생만 다른 반으로 옮기기" aria-label="한 방향 이동" onclick="openMovePicker(event, '${s.id}')">→</button>
        <button type="button" class="swaprec-btn" title="맞교환 추천: 같은 성별·비슷한 부담점수 학생을 초록색으로 표시" aria-label="맞교환 추천" onclick="startSwapRecommend(event, '${s.id}')">⇄</button>
      </div>` : ''}
    </div>
    ${isRecSource ? `<span class="swaprec-tag src">🔵 바꿀 학생</span>` : (isRecTarget ? `<span class="swaprec-tag rec">🟢 추천</span>` : '')}
    ${chipsHtml.length ? `<div style="display:flex;gap:3px;flex-wrap:wrap;">${chipsHtml.join('')}</div>` : ''}
  `;

  return card;
}

/* ══ 12. 맞바꾸기(스왑) 인터랙션 ══ */
function handleCardTap(s, curSym){
  if(viewMode !== '4th') return;
  if(Date.now() - lastAutoSwapAt < 300) return;
  if(Date.now() - lastBoardScrollAt < 300) return;   // 스크롤 직후 우발 탭 방지
  if(swapRecSource){ handleSwapRecCardClick(s.id); return; }
  if(!tapSwapSource){
    tapSwapSource = { fromClass: curSym, studentId: s.id, name: s.name, gender: s.gender };
    showToast(`🔄 [${s.name}] 선택됨! 맞바꿀 다른 학생 카드를 눌러주세요. (같은 카드 누르면 취소)`, 3500);
    renderBoard();
  } else if(tapSwapSource.studentId === s.id){
    tapSwapSource = null;
    showToast('선택이 취소되었습니다.', 1500);
    renderBoard();
  } else {
    const src = tapSwapSource;
    tapSwapSource = null;
    handleSwapStudents(src, { toClass: curSym, studentId: s.id });
  }
}

function handleSwapStudents(src, dest){
  if(!src || !dest || src.studentId === dest.studentId) return;

  const s1 = findStudentById(src.studentId);
  const s2 = findStudentById(dest.studentId);
  if(!s1 || !s2) return;

  // 카드를 고른 뒤 다른 선생님이 옮겼을 수 있으므로 지금 실제 반을 기준으로 바꾼다
  const c1 = findG4ClassOf(s1.id);
  const c2 = findG4ClassOf(s2.id);
  if(!c1 || !c2) return;
  if(c1 === c2){ renderBoard(); showToast('같은 반 학생끼리는 바꿀 필요가 없습니다.', 1800); return; }

  if(!confirmSwapDialog(s1, s2, c1, c2)){ renderBoard(); return; }

  executeSwap(s1, s2, c1, c2);
  commitBoard();
  renderBoard();

  const confs = getConflicts();
  const involvedConf = confs.find(c => c.s1.id === s1.id || c.s2.id === s1.id || c.s1.id === s2.id || c.s2.id === s2.id);
  if(involvedConf){
    if(involvedConf.type === 'split'){
      showToast(`⚠️ [분반 충돌 경고]\n${involvedConf.s1.name} 학생과 ${involvedConf.s2.name} 학생은 필수 분반(분리) 대상입니다!\n두 학생이 ${involvedConf.c1}반에 함께 배정되었습니다.`, 5000);
    } else if(involvedConf.type === 'join'){
      showToast(`⚠️ [합반 규칙 경고]\n${involvedConf.s1.name} 학생과 ${involvedConf.s2.name} 학생은 같은 반이어야 하는데 ${involvedConf.c1}반·${involvedConf.c2}반으로 나뉘었습니다!`, 5000);
    } else if(involvedConf.type === 'same-name'){
      showToast(`⚠️ [동명이인 중복 경고]\n${involvedConf.s1.name} 학생이 ${involvedConf.c1}반에 2명 중복 배정되었습니다!`, 4500);
    }
  }

  if(!involvedConf && s1.gender !== s2.gender){
    showToast(`ℹ️ [성비 변경 알림]\n남학생과 여학생을 맞바꾸어 각 반의 남녀 성비가 변경되었습니다.`, 3000);
  }
}

/* ══ 13. 도트 상세 팝오버 ══ */
function showDotPopover(event, sId, cSym){
  event.stopPropagation();
  const s = findStudentById(sId);
  if(!s) return;
  const baseVal = getBaseLevel(s);

  const pop = document.getElementById('dotPopover');
  pop.innerHTML = `
    <h4>[3-${s.g3Class}반] ${esc(s.name)} (${s.gender})</h4>
    <div class="popover-row"><span>기본 단계:</span> <b>${baseVal > 0 ? baseVal + '단계 (높을수록 우수·모범)' : '미입력'}</b></div>
    <div class="popover-row"><span>생활부진:</span> <b>${s.life ? s.life + '단계' : '0'}</b></div>
    <div class="popover-row"><span>공격성:</span> <b>${s.agg ? s.agg + '단계' : '0'}</b></div>
    <div class="popover-row"><span>학습부진:</span> <b>${s.study ? s.study + '단계' : '0'}</b></div>
    <div class="popover-row"><span>특수통합:</span> <b>${s.isSpec ? '대상 (3점)' : '아님'}</b></div>
    <div class="popover-row"><span>모범아:</span> <b>${s.isModel ? '모범아' : '아님'}</b></div>
    <div class="popover-row"><span>학부모:</span> <b>${s.isParent ? '예민 (1점)' : '보통'}</b></div>
    <div class="popover-row" style="border-top:1px dashed #cbd5e1; margin-top:5px; padding-top:5px;"><span>지도 부담점수:</span> <b style="color:var(--pri); font-size:14px;">${calcStudentScore(s)}점</b></div>
    ${(s.splitWith || []).length ? `<div style="margin-top:6px; color:#e11d48; font-weight:800;">✂️ 분반: ${s.splitWith.map(id => esc((findStudentById(id) || {}).name)).join(', ')}</div>` : ''}
    ${(s.joinWith || []).length ? `<div style="margin-top:3px; color:#1d4ed8; font-weight:800;">🤝 합반: ${s.joinWith.map(id => esc((findStudentById(id) || {}).name)).join(', ')}</div>` : ''}
    ${(s.memos || []).length ? `<div style="margin-top:3px; color:#b45309; font-weight:700;">📝 메모: ${s.memos.map(m => esc(m)).join(' / ')}</div>` : ''}
  `;

  const rect = event.currentTarget.getBoundingClientRect();
  pop.style.left = Math.min(window.innerWidth - 300, Math.max(10, rect.left - 100)) + 'px';
  pop.style.top = (rect.bottom + 6) + 'px';
  pop.style.display = 'block';
}

/* ══ 14. 상단 요약 바 ══ */
function renderSummaryBar(){
  const wrap = document.getElementById('summaryBar');
  wrap.innerHTML = '';

  const allActive = [];
  G4_SYMBOLS.forEach(s => (g4Data[s]||[]).forEach(x => { if(!x.isTrans) allActive.push(x); }));

  const totalCnt = allActive.length;
  const mTotal = allActive.filter(s => s.gender === '남').length;
  const fTotal = allActive.filter(s => s.gender === '여').length;
  const unassigned = getUnassignedStudents().length;
  const nConf = getConflicts().length;
  const avgLoad = (allActive.reduce((acc, s) => acc + calcStudentScore(s), 0) / NUM_G4).toFixed(1);

  wrap.innerHTML = `
    <div class="stat-box">
      <div class="title">총 신학년 진학 학생수</div>
      <div class="val">${totalCnt}명</div>
      <div class="sub">남 ${mTotal}명 · 여 ${fTotal}명</div>
    </div>
    <div class="stat-box">
      <div class="title">반당 평균 인원</div>
      <div class="val">${(totalCnt / NUM_G4).toFixed(1)}명</div>
      <div class="sub">반당 남 ${(mTotal/NUM_G4).toFixed(1)} · 여 ${(fTotal/NUM_G4).toFixed(1)}</div>
    </div>
    <div class="stat-box">
      <div class="title">반당 평균 부담점수</div>
      <div class="val">${avgLoad}점</div>
      <div class="sub">10개 반 균등 분산 목표</div>
    </div>
    <div class="stat-box">
      <div class="title">규칙 충돌 현황</div>
      <div class="val" style="color:${nConf ? 'var(--danger)' : 'var(--safe)'};">
        ${nConf ? `⚠️ ${nConf}건` : '✅ 0건 (완벽)'}
      </div>
      <div class="sub">${nConf ? '충돌 카드가 붉은색으로 깜빡입니다' : '모든 분반·합반·동명이인 규칙 준수'}</div>
    </div>
    ${(unassigned && totalCnt) ? `<div class="stat-box">
      <div class="title">미배정 학생</div>
      <div class="val" style="color:var(--danger);">⚠️ ${unassigned}명</div>
      <button class="btn pri" style="margin-top:4px; padding:4px 10px; font-size:12px;" onclick="assignUnassignedStudents()">이 학생들만 배정하기</button>
    </div>` : ''}
  `;
}

function updateSummaryBar(){ renderSummaryBar(); }

function updateFooterStats(){
  const all = getAllStudents();
  const m = all.filter(s => s.gender === '남' && !s.isTrans).length;
  const f = all.filter(s => s.gender === '여' && !s.isTrans).length;
  const tr = all.filter(s => s.isTrans).length;
  document.getElementById('footerStats').textContent = `전체 입력 학생: ${all.length}명 (남 ${m}, 여 ${f}) · ✈️ 전학예정 ${tr}명`;
}

/* ══ 15. 엑셀 다운로드 연동 ══ */
// 반별 명단 순서: 남 → 여, 가나다순, 전출예정은 맨 뒤
function exportListOf(sym){
  return (g4Data[sym] || []).slice().sort((a, b) => {
    if(!!a.isTrans !== !!b.isTrans) return a.isTrans ? 1 : -1;
    if(a.gender !== b.gender) return a.gender === '남' ? -1 : 1;
    return a.name.localeCompare(b.name, 'ko');
  });
}

function exportNote(s){
  const note = [];
  const baseVal = getBaseLevel(s);
  if(baseVal > 0) note.push(baseVal + '단계');
  if(s.isModel) note.push('모범');
  if(s.life > 0) note.push('생활' + s.life);
  if(s.agg > 0) note.push('공격' + s.agg);
  if(s.study > 0) note.push('학습' + s.study);
  if(s.isParent) note.push('학부모');
  return note.join(' ');
}

function exportRemark(s){
  const r = [];
  if(s.isTrans) r.push('전출예정');
  if(s.isSpec) r.push('통합(특수)');
  if((s.joinWith || []).length) r.push('쌍생아/합반');
  return r.join(', ');
}

// 내보낼 자료가 있는지 확인하고, 빠지는 학생이 있으면 먼저 물어본다
function checkBeforeExport(run){
  rebuildBoard();
  if(getAllStudents().length === 0){ showToast('학생 데이터가 없습니다.'); return; }
  if(countAssignedNow() === 0){ showToast('아직 반배정을 하지 않았습니다. [2. 반배정]에서 배정을 먼저 실행해 주세요.'); return; }
  const n = getUnassignedStudents().length;
  if(n) showConfirm(`⚠️ 아직 반이 배정되지 않은 학생이 <b>${n}명</b> 있습니다.<br>이 학생들은 명단에서 빠집니다. 그래도 진행할까요?`, run);
  else run();
}

function downloadExcel(){ checkBeforeExport(doDownloadExcel); }

function doDownloadExcel(){
  const g3Stats = {};
  for(let c=1; c<=NUM_G3; c++){
    const g = backupGenderCount(namedStudentsOf(c));
    g3Stats[String(c)] = { m: g.male, f: g.female };
  }
  const g4Classes = {};
  const allStudentsList = [];
  G4_SYMBOLS.forEach(sym => {
    g4Classes[sym] = exportListOf(sym).map(s => {
      allStudentsList.push({ name: s.name, old_class: s.g3Class, new_class: sym + '반' });
      return { name: s.name, gender: s.gender, old_class: s.g3Class, note: exportNote(s), remark: exportRemark(s), is_transfer: !!s.isTrans };
    });
  });
  try {
    const byteChars = atob(buildLocalXlsxBase64(g3Stats, g4Classes, allStudentsList));
    const bytes = new Uint8Array(byteChars.length);
    for(let i=0; i<byteChars.length; i++) bytes[i] = byteChars.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = '학급_반편성결과.xlsx';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 6000);
    showToast('엑셀(.xlsx) 파일이 다운로드되었습니다!');
  } catch(err) {
    showToast('엑셀 생성 중 오류가 발생했습니다: ' + err.message, 4500);
  }
}

function copyExcelTable(){ checkBeforeExport(doCopyExcelTable); }

function doCopyExcelTable(){
  const lines = [['배정반', '번호', '이전반', '출석번호', '성명', '성별', '참고', '비고'].join('\t')];
  G4_SYMBOLS.forEach(sym => {
    exportListOf(sym).forEach((s, idx) => {
      lines.push([sym + '반', idx + 1, s.g3Class + '반', (s.num || '') + '번', s.name, s.gender, exportNote(s), exportRemark(s)].join('\t'));
    });
  });
  const text = lines.join('\n');
  if(navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(text).then(() => {
      showToast('📋 복사 완료! 엑셀을 열고 Ctrl+V로 붙여넣으세요.', 3500);
    }).catch(() => fallbackCopyText(text));
  } else {
    fallbackCopyText(text);
  }
}

function fallbackCopyText(text){
  const ta = document.createElement('textarea');
  ta.value = text;
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  ta.remove();
  showToast('📋 복사 완료! 엑셀을 열고 Ctrl+V로 붙여넣으세요.', 3500);
}

/* 순수 JS .xlsx 생성기 (비압축 ZIP STORE + XML) */
function buildLocalXlsxBase64(g3Stats, g4Classes, allStudentsList){
  function xmlEsc(v){
    return String(v == null ? '' : v)
      .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }
  function colName(c){
    let s = '';
    while(c > 0){ const m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = Math.floor((c - 1) / 26); }
    return s;
  }
  function makeSheetXml(rows){
    let out = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>';
    rows.forEach((r, ri) => {
      out += `<row r="${ri+1}">`;
      r.forEach((val, ci) => {
        if(val === '' || val == null) return;
        const ref = colName(ci+1) + (ri+1);
        if(typeof val === 'number'){
          out += `<c r="${ref}"><v>${val}</v></c>`;
        } else {
          out += `<c r="${ref}" t="inlineStr"><is><t>${xmlEsc(val)}</t></is></c>`;
        }
      });
      out += '</row>';
    });
    out += '</sheetData></worksheet>';
    return out;
  }

  // Sheet 1: 학생수
  const s1Rows = [['구분', '반', '남', '여', '합계']];
  for(let c=1; c<=NUM_G3; c++){
    const st = g3Stats[String(c)] || {m:0, f:0};
    s1Rows.push(['이전반', c+'반', st.m, st.f, st.m + st.f]);
  }
  G4_SYMBOLS.forEach(sym => {
    const list = g4Classes[sym] || [];
    const m = list.filter(x => x.gender === '남' && !x.is_transfer).length;
    const f = list.filter(x => x.gender === '여' && !x.is_transfer).length;
    s1Rows.push(['배정반', sym+'반', m, f, m + f]);
  });

  // Sheet 2: 학급 배정
  const s2Rows = [['번호', '이전반', '성명', '배정반']];
  allStudentsList.forEach((st, idx) => {
    s2Rows.push([idx+1, st.old_class+'반', st.name, st.new_class]);
  });

  // Sheet 3: 배정 명단
  const s3Rows = [['배정반', '번호', '이전반', '성명', '성별', '참고', '비고']];
  G4_SYMBOLS.forEach(sym => {
    const list = g4Classes[sym] || [];
    list.forEach((st, idx) => {
      s3Rows.push([sym+'반', idx+1, st.old_class+'반', st.name, st.gender, st.note || '', st.remark || '']);
    });
  });

  const files = {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="학생수" sheetId="1" r:id="rId1"/><sheet name="학급 배정" sheetId="2" r:id="rId2"/><sheet name="2027학년도 학급" sheetId="3" r:id="rId3"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': makeSheetXml(s1Rows),
    'xl/worksheets/sheet2.xml': makeSheetXml(s2Rows),
    'xl/worksheets/sheet3.xml': makeSheetXml(s3Rows)
  };

  // CRC32
  const crcTable = new Uint32Array(256);
  for(let i=0;i<256;i++){
    let c=i;
    for(let k=0;k<8;k++) c = (c&1) ? (0xedb88320 ^ (c>>>1)) : (c>>>1);
    crcTable[i] = c>>>0;
  }
  function crc32(buf){
    let crc = 0xffffffff;
    for(let i=0;i<buf.length;i++) crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
    return (crc ^ 0xffffffff) >>> 0;
  }

  const enc = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  Object.keys(files).forEach(name => {
    const nameBytes = enc.encode(name);
    const dataBytes = enc.encode(files[name]);
    const crc = crc32(dataBytes);
    const len = dataBytes.length;

    const lh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 0, true); // STORE
    lv.setUint32(14, crc, true);
    lv.setUint32(18, len, true);
    lv.setUint32(22, len, true);
    lv.setUint16(26, nameBytes.length, true);
    lh.set(nameBytes, 30);

    const ch = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 0, true); // STORE
    cv.setUint32(16, crc, true);
    cv.setUint32(20, len, true);
    cv.setUint32(24, len, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    ch.set(nameBytes, 46);

    localParts.push(lh, dataBytes);
    centralParts.push(ch);
    offset += lh.length + len;
  });

  const cdSize = centralParts.reduce((s, a) => s + a.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, centralParts.length, true);
  ev.setUint16(10, centralParts.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const totalLen = offset + cdSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  localParts.forEach(p => { out.set(p, pos); pos += p.length; });
  centralParts.forEach(p => { out.set(p, pos); pos += p.length; });
  out.set(eocd, pos);

  let bin = '';
  const chunk = 0x8000;
  for(let i=0; i<out.length; i+=chunk){
    bin += String.fromCharCode.apply(null, out.subarray(i, i+chunk));
  }
  return btoa(bin);
}

