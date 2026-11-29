(() => {
const isEnglish = document.documentElement.dataset.course === 'english';
const D = window.N2_DATA;
const workerUrl = new URL('sw.js', document.currentScript.src);
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store = {
  get(k, d){ try{ const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); }catch(e){ return d; } },
  set(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} }
};
const shuffle = a => { a = a.slice(); for(let i = a.length - 1; i > 0; i--){ const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

/* ---------- build decks: type -> [{id,label,cards}] ---------- */
const TYPES = isEnglish ? {
  d: {label:'Lộ trình', icon:'📅', unit:'Ngày'},
  p: {label:'Từ loại', icon:'Aa', unit:'Nhóm'}
} : {
  kanji:   {label:'Hán Tự',   icon:'字', unit:'Nhóm'},
  vocab:   {label:'Từ Vựng',  icon:'語', unit:'Trang'},
  grammar: {label:'Ngữ Pháp', icon:'文', unit:'Chương'},
  adverbs: {label:'Phó từ', icon:'副', unit:'Nhóm'},
  affixes: {label:'Tiền tố / Hậu tố', icon:'接', unit:'Nhóm'}
};
const isSupplement = type => type === 'adverbs' || type === 'affixes';
const UNITS = Object.fromEntries(Object.keys(TYPES).map(key => [key, []]));
const posLabels = {n:'Danh từ', v:'Động từ', adj:'Tính từ', adv:'Trạng từ'};
function buildEnglishDecks(){
  const words = window.ENGLISH_WORDS.map(w => ({...w, _t:'english', id:'w' + w.n, parts:w.pos.split(',').map(p => p.trim())}));
  const days = new Map();
  words.forEach(w => {
    if(!days.has(w.d)) days.set(w.d, []);
    days.get(w.d).push(w);
  });
  for(const [day, cards] of days){
    UNITS.d.push({id:day, label:`Ngày ${day} · Từ ${cards[0].n}–${cards.at(-1).n}`, cards});
  }
  Object.entries({...posLabels, other:'Từ loại khác'}).forEach(([key, label], i) => {
    const cards = words.filter(w => key === 'other' ? !w.parts.some(p => Object.hasOwn(posLabels, p)) : w.parts.includes(key));
    UNITS.p.push({id:i + 1, label, cards});
  });
}
function buildJapaneseDecks(){
  const byK = {};
  D.kanji.forEach(k => (byK[k.g] ||= []).push({...k, _t:'kanji', id:'k' + k.k, _u:k.g}));
  Object.keys(byK).map(Number).sort((a,b) => a - b).forEach(g => UNITS.kanji.push({id:g, label:'Nhóm ' + g, cards:byK[g]}));
  const byV = {};
  D.vocab.forEach(v => (byV[v.page] ||= []).push({...v, _t:'vocab', id:'v' + v.n, _u:v.page}));
  Object.keys(byV).map(Number).sort((a,b) => a - b).forEach(p => UNITS.vocab.push({id:p, label:'Trang ' + p, cards:byV[p]}));
  D.grammar.forEach(c => UNITS.grammar.push({id:c.n, label:'Chương ' + c.n + ' · ' + c.t, cards:c.items.map(i => ({...i, _t:'grammar', id:'g' + i.id, _u:c.n}))}));
  for(const [type, prefix] of [['adverbs', 'adv-'], ['affixes', 'affix-']]){
    D[type].forEach(group => {
      const cards = group.items.map(item => ({...item, _t:type, id:prefix + item.n, _u:group.n, topic:group.t}));
      UNITS[type].push({id:group.n, label:`Nhóm ${group.n} · ${group.t}`, cards});
    });
  }
}
if(isEnglish) buildEnglishDecks(); else buildJapaneseDecks();
const ALL = Object.fromEntries(Object.entries(UNITS).map(([key, units]) => [key, [...new Set(units.flatMap(u => u.cards))]]));

const courseName = isEnglish ? 'Anh' : 'Nhật';
const forwardLabel = courseName + ' → Việt';
const reverseLabel = 'Việt → ' + courseName;
const [forward, reverse] = isEnglish ? ['ev', 've'] : ['jv', 'vj'];
const supportsSpeech = Boolean(window.speechSynthesis && window.SpeechSynthesisUtterance);
const pref = key => (isEnglish ? (key === 'type' ? 'oxford-sec' : 'oxford-' + key) : 'n2w-' + key);
const defaultType = isEnglish ? 'd' : 'kanji';
const defaultUnits = Object.fromEntries(Object.keys(TYPES).map(key => [key, [1]]));
const modes = ['card', 'list', 'quiz'];
const counts = [10, 20, 50, 0];
const directions = [[forward, forwardLabel], [reverse, reverseLabel]];
if(isEnglish && supportsSpeech) directions.push(['listen', 'Nghe → Việt']);
const kanjiDirections = [['kh', 'Kanji → Hiragana'], ['hk', 'Hiragana → Kanji']];

/* ---------- state ---------- */
const S = {
  mode: store.get(pref('mode'), 'card'),
  type: store.get(pref('type'), defaultType),
  units: {...defaultUnits, ...store.get(pref('units'), {})},
  reverse: store.get(pref('rev'), false),
  shuffled: false, order: null,
  onlyNew: isEnglish && store.get(pref('only-new'), false),
  idx: 0, flip: false,
  search: '',
  ddOpen: false,
  quiz: null,
  qdir: store.get(pref('qdir'), forward),
  qkanjiDir: isEnglish ? null : store.get(pref('qkanji-dir'), 'kh'),
  qcount: store.get(pref('qcount'), 20),
  qkanji: store.get(pref('qkanji'), 'all')
};
if(isEnglish && S.type === 'r'){
  S.onlyNew = true;
  S.units.d = UNITS.d.map(u => u.id);
}
if(!Object.hasOwn(TYPES, S.type)) S.type = defaultType;
if(!modes.includes(S.mode)) S.mode = 'card';
if(!counts.includes(S.qcount)) S.qcount = 20;
if(!directions.some(([id]) => id === S.qdir)) S.qdir = forward;
if(!isEnglish && !kanjiDirections.some(([id]) => id === S.qkanjiDir)) S.qkanjiDir = 'kh';
const knownKey = isEnglish ? 'oxford3000-known' : 'n2w-known';
const savedKnown = store.get(knownKey, isEnglish ? store.get('n2-known', []) : []);
const known = new Set(Array.isArray(savedKnown) ? savedKnown : []);
const saveKnown = () => store.set(knownKey, [...known]);
function saveState(){
  store.set(pref('mode'), S.mode);
  store.set(pref('type'), S.type);
  store.set(pref('units'), S.units);
  store.set(pref('rev'), S.reverse);
  if(isEnglish) store.set(pref('only-new'), S.onlyNew);
}
function setScope(){
  if(isEnglish && location.hash) history.replaceState(null, '', location.href.split('#')[0]);
  resetCard();
  resetQuiz();
  saveState();
  render();
}

function applyEnglishRoute(){
  const match = location.hash.match(/^#([dpr])(\d*)$/);
  if(!match) return;
  const [, section, number] = match;
  const type = section === 'r' ? 'd' : section;
  const units = UNITS[type];
  const id = Number(number);
  S.type = type;
  S.onlyNew = section === 'r' || number === '0';
  S.units[type] = id && units.some(u => u.id === id) ? [id] : (S.onlyNew ? units.map(u => u.id) : [units[0].id]);
  resetCard();
  resetQuiz();
}

const selUnits = () => (S.units[S.type] || []);
function baseCards(){
  const set = new Set(selUnits());
  return [...new Set(UNITS[S.type].filter(u => set.has(u.id)).flatMap(u => u.cards))];
}
function activeCards(){
  let c = baseCards();
  if(S.shuffled){
    if(!S.order || S.order.key !== c.map(x => x.id).join()) S.order = {key:c.map(x => x.id).join(), ids:shuffle(c.map(x => x.id))};
    const m = new Map(c.map(x => [x.id, x]));
    c = S.order.ids.map(id => m.get(id));
  }
  if(S.onlyNew) c = c.filter(x => !known.has(x.id));
  return c;
}

/* ---------- speech ---------- */
const speechLanguage = isEnglish ? 'en-US' : 'ja-JP';
let voice = null;
function pickVoice(){
  const voices = speechSynthesis.getVoices();
  voice = voices.find(v => v.lang === speechLanguage) || voices.find(v => v.lang.startsWith(speechLanguage.slice(0, 2))) || null;
}
if(supportsSpeech){ pickVoice(); speechSynthesis.addEventListener('voiceschanged', pickVoice); }
function speak(text){
  if(!supportsSpeech || !text) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(isEnglish ? text : text.replace(/[〜～]/g, ''));
  u.lang = speechLanguage; u.rate = .9; if(voice) u.voice = voice;
  speechSynthesis.speak(u);
}
function speakText(c){
  if(isEnglish) return c.w;
  if(isSupplement(c._t)) return c.r.split(/[／/]/, 1)[0].trim().replace(/[（()）]/g, '');
  if(c._t === 'kanji') return c.ex?.[0]?.w || c.k;
  return c._t === 'vocab' ? (c.k || c.w) : (c.j || c.p);
}

/* ---------- render helpers ---------- */
const ruby = parts => (parts || []).map(([t, r]) => r ? `<ruby>${esc(t)}<rt>${esc(r)}</rt></ruby>` : esc(t)).join('');
const plain = c => c._t === 'kanji' ? c.k : c.w || c.p;

function frontHTML(c){
  if(isEnglish){
    const prompt = S.reverse ? `<div class="big vi">${esc(c.m)}</div>` : `<div class="big w" lang="en">${esc(c.w)}</div>`;
    return `<span class="tag">Ngày ${c.d} · ${S.reverse ? reverseLabel : forwardLabel}</span>${prompt}`;
  }
  const unit = TYPES[c._t].unit + ' ' + c._u;
  if(S.reverse){
    const sub = c._t === 'kanji' ? `<div class="hv">${esc(c.hv)}</div>` : c._t === 'vocab' && c.hv ? `<div class="hv">${esc(c.hv)}</div>` : '';
    return `<span class="tag">${unit} · Việt → Nhật</span><div class="big vi">${esc(c.m)}</div>${sub}`;
  }
  if(c._t === 'kanji') return `<span class="tag">${unit}</span><div class="big k">${esc(c.k)}</div>`;
  if(c._t === 'vocab') return `<span class="tag">${unit}</span><div class="big w">${esc(c.w)}</div>`;
  if(isSupplement(c._t)) return `<span class="tag">${esc(TYPES[c._t].label)} · ${unit}</span><div class="big g pattern" lang="ja">${esc(c.w)}</div>`;
  return `<span class="tag">${unit}</span><div class="big g">${esc(c.p)}</div><div style="margin-top:12px;color:var(--muted);font-size:14px" class="jp">${esc(c.s)}</div>`;
}
function backHTML(c){
  if(isEnglish){
    return `<div class="back-head word-back">
      <div class="big w" lang="en">${esc(c.w)}</div>
      ${c.pr ? `<div class="read">${esc(c.pr)}</div>` : ''}
      ${c.pos ? `<div class="hv">${esc(c.pos)}</div>` : ''}
      <div class="mean">${esc(c.m)}</div></div>`;
  }
  if(c._t === 'kanji'){
    const ex = (c.ex || []).map(e => `<div class="ex"><span class="w">${esc(e.w)}</span><span class="r">${esc(e.r)}</span><span class="m">${esc(e.m)}</span></div>`).join('');
    return `<div class="back-head"><div class="big k">${esc(c.k)}</div><div class="hv">${esc(c.hv)}</div><div class="mean">${esc(c.m)}</div></div>
      <div class="rows">
        ${c.on?.length ? `<div class="row"><div class="lb">Âm On</div><div class="jp">${esc(c.on.join('、'))}</div></div>` : ''}
        ${c.kun?.length ? `<div class="row"><div class="lb">Âm Kun</div><div class="jp">${esc(c.kun.join('、'))}</div></div>` : ''}
        ${ex ? `<div class="row"><div class="lb">Từ ví dụ</div>${ex}</div>` : ''}
      </div>`;
  }
  if(c._t === 'vocab'){
    return `<div class="back-head" style="margin:auto 0"><div class="big w">${esc(c.w)}</div>
      ${c.k && c.k !== c.w ? `<div class="read">${esc(c.k)}</div>` : ''}
      ${c.hv ? `<div class="hv">${esc(c.hv)}</div>` : ''}
      <div class="mean" style="font-size:24px;margin-top:12px">${esc(c.m)}</div></div>`;
  }
  if(isSupplement(c._t)){
    const examples = (c.ex || []).map(e => `<div class="ex"><span class="w" lang="ja">${esc(e.w)}</span>${e.r ? `<span class="r" lang="ja">${esc(e.r)}</span>` : ''}<span class="m">${esc(e.m)}</span></div>`).join('');
    return `<div class="back-head"><div class="big g pattern" lang="ja">${esc(c.w)}</div>
      ${c.r && c.r !== c.w ? `<div class="read" lang="ja">${esc(c.r)}</div>` : ''}
      <div class="mean">${esc(c.m)}</div></div>
      <div class="rows">
        ${c.s ? `<div class="row"><div class="lb">Cách dùng</div><div>${esc(c.s)}</div></div>` : ''}
        ${examples ? `<div class="row"><div class="lb">Ví dụ</div>${examples}</div>` : ''}
      </div>`;
  }
  return `<div class="back-head"><div class="big g">${esc(c.p)}</div><div class="mean">${esc(c.m)}</div></div>
    <div class="rows">
      <div class="row"><div class="lb">Cấu trúc</div><div class="jp">${esc(c.s)}</div></div>
      <div class="row"><div class="lb">Ví dụ</div>
        <div class="jp" style="font-size:18px;line-height:2.1">${c.jf ? ruby(c.jf) : esc(c.j)}</div>
        <div style="margin-top:4px;color:var(--text-2)">${esc(c.v)}</div>
      </div>
    </div>`;
}

/* ---------- sub bar ---------- */
function renderSub(){
  const scroll = $('#ddp .dd-list')?.scrollTop || 0;
  const units = UNITS[S.type], sel = new Set(selUnits());
  const unitLabel = sel.size === 0 ? 'Chưa chọn ' + TYPES[S.type].unit.toLowerCase()
    : sel.size === 1 ? units.find(u => u.id === [...sel][0])?.label.split(' · ')[0]
    : sel.size === units.length ? 'Tất cả ' + TYPES[S.type].unit.toLowerCase() : `Đã chọn ${sel.size} ${TYPES[S.type].unit.toLowerCase()}`;
  const dd = S.ddOpen ? `<div class="dd-panel ${isSupplement(S.type) ? 'topics' : ''}" id="ddp">
      <div class="dd-top"><button data-dd="all">Chọn tất cả</button><button data-dd="none">Bỏ chọn</button><button data-dd="new">Còn chưa thuộc</button></div>
      <div class="dd-list">${units.map(u => {
        const k = u.cards.filter(c => known.has(c.id)).length;
        return `<label class="dd-item"><input type="checkbox" data-u="${u.id}" ${sel.has(u.id) ? 'checked' : ''}><span class="t" title="${esc(u.label)}">${esc(u.label)}</span><span class="c"><b>${k}</b>/${u.cards.length}</span></label>`;
      }).join('')}</div></div>` : '';
  const filterNew = `<label class="chk ${S.onlyNew ? 'on' : ''}"><input type="checkbox" id="onlyNew" ${S.onlyNew ? 'checked' : ''}> Chỉ thẻ chưa thuộc</label>`;
  const flashOnly = S.mode !== 'quiz' ? `
    <div class="grow"></div>
    <button class="ctl ${S.reverse ? 'rev' : ''}" id="rev">🔄 ${S.reverse ? reverseLabel : forwardLabel}</button>
    ${filterNew}
    <button class="ctl ${S.shuffled ? 'shuf' : ''}" id="shuf">🔀 Trộn thẻ</button>` : isEnglish ? filterNew : '';
  $('#subbar').innerHTML = `
    <select class="ctl" id="type" aria-label="Phần học">${Object.entries(TYPES).map(([k, t]) => `<option value="${k}" ${k === S.type ? 'selected' : ''}>${t.icon} ${t.label} (${ALL[k].length})</option>`).join('')}</select>
    <div class="dd"><button class="ctl dd-btn" id="ddb" aria-expanded="${S.ddOpen}">📅 ${esc(unitLabel)} ▾</button>${dd}</div>
    ${flashOnly}`;
  if(S.ddOpen) $('#ddp .dd-list').scrollTop = scroll;
  $('#crumb').innerHTML = `${TYPES[S.type].label} / <b>${esc(unitLabel)}</b> (${baseCards().length} thẻ)`;
  document.querySelectorAll('#modes button').forEach(b => b.classList.toggle('on', b.dataset.m === S.mode));
}

/* ---------- views ---------- */
function renderCard(){
  const cards = activeCards();
  if(!cards.length) return emptyHTML();
  S.idx = Math.max(0, Math.min(S.idx, cards.length - 1));
  const c = cards[S.idx], isK = known.has(c.id);
  const lc = baseCards().filter(x => known.has(x.id)).length;
  return `
    <div class="prog"><span>${S.idx + 1} / ${cards.length}</span><div class="bar"><i style="width:${(S.idx + 1) / cards.length * 100}%"></i></div><span class="lc">✓ ${lc}/${baseCards().length}</span></div>
    <div class="fc ${S.flip ? 'flip' : ''}" id="fc"><div class="fc-in">
      <div class="face front">${frontHTML(c)}${isK ? '<span class="learned">✓ Đã thuộc</span>' : ''}<span class="hint">Chạm để lật thẻ</span></div>
      <div class="face back">${backHTML(c)}</div>
    </div></div>
    <div class="nav">
      <button class="nb" id="prev" ${S.idx === 0 ? 'disabled' : ''}>← Trước</button>
      <button class="nb ico" id="spk" title="Phát âm">🔊</button>
      <button class="nb know ${isK ? 'on' : ''}" id="know">${isK ? '✓ Đã thuộc' : '☐ Đánh dấu thuộc'}</button>
      <button class="nb gold" id="next" ${S.idx >= cards.length - 1 ? 'disabled' : ''}>Sau →</button>
    </div>
    <div class="keys"><kbd>Space</kbd> lật · <kbd>←</kbd><kbd>→</kbd> chuyển · <kbd>M</kbd> đánh dấu thuộc · <kbd>S</kbd> phát âm · <kbd>R</kbd> đảo chiều</div>`;
}
function emptyHTML(){
  const none = selUnits().length === 0;
  return `<div class="empty"><div class="e">${none ? '📅' : '🎉'}</div>
    <h3>${none ? 'Chưa chọn ' + TYPES[S.type].unit.toLowerCase() + ' nào' : S.onlyNew ? 'Bạn đã thuộc hết thẻ trong phần này!' : 'Không có thẻ nào.'}</h3>
    <p>${none ? 'Chọn ít nhất một ' + TYPES[S.type].unit.toLowerCase() + ' ở thanh phía trên để bắt đầu học.' : 'Xuất sắc! Chuyển sang "Ôn tập" để kiểm tra hoặc chọn thêm phần khác.'}</p>
    ${none ? `<button class="nb gold" data-pick-first>Chọn ${esc(UNITS[S.type][0].label.split(' · ')[0])}</button>` : `<button class="nb gold" data-go-quiz>🎯 Ôn tập ngay</button>`}</div>`;
}
function listRow(c, i, cur){
  const a = plain(c);
  const sub = isEnglish ? `<div class="r">${esc(c.pr)} ${c.pos ? `<span class="h">${esc(c.pos)}</span>` : ''}</div><div class="m">${esc(c.m)}</div>`
    : c._t === 'kanji' ? `<div class="h">${esc(c.hv)}</div><div class="m">${esc(c.m)}</div>`
    : c._t === 'vocab' ? `<div class="r">${c.k !== c.w ? esc(c.k) : ''}${c.hv ? ` <span class="h">${esc(c.hv)}</span>` : ''}</div><div class="m">${esc(c.m)}</div>`
    : `<div class="r">${esc(c.s)}</div><div class="m">${esc(c.m)}</div>`;
  const details = isSupplement(c._t) ? `<div class="r" lang="ja">${c.r === c.w ? '' : esc(c.r)}</div><div class="m">${esc(c.m)}</div>` : sub;
  return `<div class="li ${cur ? 'cur' : ''} ${isSupplement(c._t) ? 'supplement' : ''}" data-jump="${i}"><span class="no">${i + 1}</span><span class="a" lang="${isEnglish ? 'en' : 'ja'}">${esc(a)}</span><div class="b">${details}</div><button class="ok ${known.has(c.id) ? 'on' : ''}" data-tog="${esc(c.id)}" title="Đánh dấu thuộc">✓</button></div>`;
}
function renderList(){
  const cards = activeCards();
  if(!cards.length) return emptyHTML();
  const q = S.search.trim().toLowerCase();
  const rows = cards.map((c, i) => [c, i]).filter(([c]) => !q || [plain(c), c.m, c.k, c.hv, c.s, c.r, c.pr, c.pos, c.topic, ...(isSupplement(c._t) ? (c.ex || []).flatMap(e => [e.w, e.r, e.m]) : [])].some(x => String(x || '').toLowerCase().includes(q)));
  const placeholder = isEnglish ? 'Tìm từ tiếng Anh, phiên âm hoặc nghĩa…'
    : isSupplement(S.type) ? 'Tìm từ, cách đọc, nghĩa hoặc ví dụ…' : 'Tìm chữ Hán, cách đọc, Hán Việt, nghĩa…';
  return `<input class="search" id="search" placeholder="🔍 ${placeholder}" aria-label="${placeholder}" value="${esc(S.search)}">
    <div class="cnt">${rows.length} / ${cards.length} thẻ · ✓ ${cards.filter(c => known.has(c.id)).length} đã thuộc</div>
    <div id="rows">${rows.map(([c, i]) => listRow(c, i, i === S.idx)).join('')}</div>`;
}

/* ---------- quiz ---------- */
const normalize = text => text.trim().toLocaleLowerCase();
const englishQuizItem = c => ({word:c.w, vi:c.m, read:c.pr, pos:c.pos, t:'english', tag:`Từ vựng · Ngày ${c.d}`});
const toHiragana = text => (text || '').trim().normalize('NFKC')
  .replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
const isHiragana = text => /^[ぁ-ゖー]+$/.test(text);
const toKanji = () => S.qkanjiDir === 'hk';
const kanjiTypes = {all:['kanji', 'kword'], single:['kanji'], compound:['kword']};
const isKanjiItem = item => item.t === 'kanji' || item.t === 'kword';
let kanjiReadings;

function kunPair(kanji, reading){
  const suffix = reading.match(/\(([^)]+)\)$/);
  return [kanji + (suffix?.[1] || ''), reading.replace(/[()]/g, '')];
}
function kanjiQuizItems(cards){
  const items = [];
  for(const card of cards){
    const [word, reading] = card.on?.length ? [card.k, card.on[0]] : kunPair(card.k, card.kun?.[0] || '');
    const read = toHiragana(reading);
    if(isHiragana(read)){
      items.push({word, read, vi:card.m, hv:card.hv, t:'kanji', tag:`Chữ đơn · Nhóm ${card._u}`});
    }
    for(const example of card.ex || []){
      const word = example.w;
      const read = toHiragana(example.r);
      if(word?.length > 1 && isHiragana(read)){
        items.push({word, read, vi:example.m, t:'kword', tag:`Từ ghép · Nhóm ${card._u}`});
      }
    }
  }
  return items;
}
function buildKanjiReadings(){
  const byWord = new Map();
  function add(word, reading){
    const read = toHiragana(reading);
    if(!word || !isHiragana(read)) return;
    if(!byWord.has(word)) byWord.set(word, new Set());
    byWord.get(word).add(read);
  }
  for(const card of ALL.kanji){
    for(const read of card.on || []) add(card.k, read.replace(/^-/, ''));
    for(const read of card.kun || []) add(...kunPair(card.k, read));
    for(const example of card.ex || []) add(example.w, example.r);
  }
  for(const card of ALL.vocab) add(card.w, card.k);
  return byWord;
}
function quizItems(){
  if(isEnglish){
    const unique = new Map();
    baseCards().forEach(c => {
      if(S.onlyNew && known.has(c.id)) return;
      const key = JSON.stringify([normalize(c.w), normalize(c.m)]);
      if(!unique.has(key)) unique.set(key, englishQuizItem(c));
    });
    return [...unique.values()];
  }
  if(S.type === 'kanji'){
    const types = kanjiTypes[S.qkanji] || kanjiTypes.all;
    const unique = new Map();
    for(const item of kanjiQuizItems(baseCards())){
      if(!types.includes(item.t)) continue;
      const key = toKanji() ? JSON.stringify([item.word, item.read]) : item.word;
      if(!unique.has(key)) unique.set(key, item);
    }
    return [...unique.values()];
  }
  const out = [];
  baseCards().forEach(c => {
    if(c._t === 'vocab'){
      out.push({word:c.w, vi:c.m, hv:c.hv, read:c.k !== c.w ? c.k : '', t:'vocab', tag:`Từ vựng · Trang ${c._u}`});
    } else if(isSupplement(c._t)){
      out.push({word:c.w, vi:c.m, read:c.r, speech:speakText(c), example:c.ex?.[0], t:c._t, tag:c.topic});
    } else {
      out.push({word:c.p, vi:c.m, hv:'', read:c.s, t:'grammar', tag:`Ngữ pháp · Chương ${c._u}`});
    }
  });
  return out;
}
function distractorPool(type){
  if(type === 'english') return ALL.d.map(c => ({word:c.w, vi:c.m}));
  if(isSupplement(type)) return ALL[type].map(c => ({word:c.w, vi:c.m}));
  if(type === 'vocab') return ALL.vocab.map(v => ({word:v.w, vi:v.m}));
  return ALL.grammar.map(g => ({word:g.p, vi:g.m}));
}
function similarity(a, b){
  let score = a.length === b.length ? 2 : 0;
  for(let i = 0; i < a.length; i++) if(a[i] === b[i]) score++;
  return score;
}
function buildKanjiQuestion(item, pool){
  const writing = toKanji();
  const key = writing ? 'word' : 'read';
  const right = item[key];
  const candidates = new Map();
  for(const other of pool){
    if(other.word === item.word) continue;
    // Other valid readings and spellings must not be graded as incorrect.
    if(writing ? kanjiReadings.get(other.word)?.has(item.read) : kanjiReadings.get(item.word)?.has(other.read)) continue;
    const value = other[key];
    if(value === right) continue;
    const score = similarity(item.read, other.read) + (writing ? similarity(item.word, other.word) : 0);
    if(score > (candidates.get(value) ?? -1)) candidates.set(value, score);
  }
  const wrong = [...candidates].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([value]) => value);
  const opts = shuffle([right, ...wrong]);
  return {item, opts, ans:opts.indexOf(right), picked:null};
}
function buildQuestion(item, pool){
  const key = S.qdir === reverse ? 'word' : 'vi';
  const right = item[key];
  const word = normalize(item.word);
  const meaning = normalize(item.vi);
  const seen = new Set([normalize(right)]);
  const wrong = [];
  const start = Math.floor(Math.random() * pool.length);
  for(let offset = 0; offset < pool.length && wrong.length < 3; offset++){
    const p = pool[(start + offset) % pool.length];
    const v = p[key];
    if(!v || seen.has(normalize(v)) || normalize(p.word || '') === word || normalize(p.vi || '') === meaning) continue;
    seen.add(normalize(v));
    wrong.push(v);
  }
  const opts = shuffle([right, ...wrong]);
  return {item, opts, ans:opts.indexOf(right), picked:null};
}
function startQuiz(list){
  let items = shuffle(list || quizItems());
  if(!items.length) return;
  if(!list && S.qcount && items.length > S.qcount) items = items.slice(0, S.qcount);
  const pools = new Map();
  if(S.type === 'kanji'){
    kanjiReadings ||= buildKanjiReadings();
    const deck = kanjiQuizItems(ALL.kanji);
    for(const type of kanjiTypes.all) pools.set(type, shuffle(deck.filter(item => item.t === type)));
  }
  const questions = items.map(item => {
    if(isKanjiItem(item)) return buildKanjiQuestion(item, pools.get(item.t));
    if(!pools.has(item.t)) pools.set(item.t, shuffle(distractorPool(item.t)));
    return buildQuestion(item, pools.get(item.t));
  });
  S.quiz = {qs:questions, i:0, score:0, done:false};
  render();
}
function renderQuiz(){
  const Q = S.quiz;
  if(!Q){
    const n = quizItems().length;
    const kanji = S.type === 'kanji';
    const quizDirections = kanji ? kanjiDirections : directions;
    const direction = kanji ? S.qkanjiDir : S.qdir;
    const availability = kanji && !selUnits().length ? 'Chọn ít nhất một nhóm Hán tự để bắt đầu.'
      : `Có ${n} câu từ phần đã chọn${S.qcount && n > S.qcount ? ` · sẽ lấy ngẫu nhiên ${S.qcount} câu` : ''}.`;
    return `<div class="qset">
      <h2>🎯 Ôn tập trắc nghiệm</h2>
      <div><div class="lbl">Chiều câu hỏi</div><div class="pills">
        ${quizDirections.map(([k, label]) => `<button class="pill ${direction === k ? 'on' : ''}" data-qdir="${k}" aria-pressed="${direction === k}">${label}</button>`).join('')}</div></div>
      ${kanji ? `<div><div class="lbl">Loại câu hỏi Kanji</div><div class="pills">
        ${[['all', 'Tất cả'], ['single', 'Chữ đơn'], ['compound', 'Từ ghép']].map(([k, l]) => `<button class="pill ${S.qkanji === k ? 'on' : ''}" data-qk="${k}">${l}</button>`).join('')}</div></div>` : ''}
      <div><div class="lbl">Số câu</div><div class="pills">
        ${counts.map(k => `<button class="pill ${S.qcount === k ? 'on' : ''}" data-qc="${k}">${k || 'Tất cả'}</button>`).join('')}</div></div>
      <div style="color:var(--muted);font-size:13px">${availability}</div>
      <button class="nb gold" id="qstart" ${n < 1 ? 'disabled' : ''} style="align-self:flex-start">Bắt đầu ▶</button>
    </div>`;
  }
  if(Q.done){
    const pct = Math.round(Q.score / Q.qs.length * 100);
    const wrong = Q.qs.filter(q => q.picked !== q.ans);
    return `<div class="res"><div class="pct">${pct}%</div>
      <div class="msg">Đúng ${Q.score} / ${Q.qs.length} câu · ${pct >= 90 ? 'Tuyệt vời! 🎉' : pct >= 70 ? 'Khá tốt! 💪' : 'Cố gắng thêm nhé! 📚'}</div>
      <div class="nav" style="margin-top:0">
        <button class="nb gold" id="qagain">🔁 Làm lượt mới</button>
        ${wrong.length ? `<button class="nb" id="qwrong">❌ Ôn lại ${wrong.length} câu sai</button>` : ''}
        <button class="nb" id="qsetup">⚙ Cài đặt</button>
      </div>
      ${wrong.length ? `<div class="wl"><h4>Các câu sai</h4>${wrong.map(q => `<div class="li"><span class="a">${esc(q.item.word)}</span><div class="b"><div class="r">${esc(q.item.read)}${q.item.hv ? ` <span class="h">${esc(q.item.hv)}</span>` : ''}</div><div class="m">${esc(q.item.vi)}</div></div></div>`).join('')}</div>` : ''}
    </div>`;
  }
  const q = Q.qs[Q.i], it = q.item, answered = q.picked != null;
  const kanji = isKanjiItem(it);
  const listening = !kanji && S.qdir === 'listen';
  const toVietnamese = S.qdir !== reverse;
  const promptWord = kanji && toKanji() ? it.read : it.word;
  const wordStyle = it.t === 'grammar' ? 'g' : isSupplement(it.t) ? 'g pattern' : 'w';
  const wordPrompt = `<div class="big ${wordStyle}" lang="${isEnglish ? 'en' : 'ja'}">${esc(promptWord)}</div>`;
  const instruction = kanji ? `<p class="qinstruction">${toKanji() ? 'Chọn cách viết đúng bằng Kanji.' : 'Chọn cách đọc đúng bằng hiragana.'}</p>` : '';
  const prompt = kanji ? wordPrompt : listening ? `<button class="nb" id="qspk">🔊 Nghe từ</button>${answered ? wordPrompt : ''}`
    : toVietnamese ? wordPrompt : `<div class="big vi">${esc(it.vi)}</div>`;
  const hint = it.hv || (isEnglish && it.pos);
  const example = it.example && (answered || (toVietnamese && it.t === 'affixes'))
    ? `<div class="qexample"><span lang="ja">${esc(it.example.w)}</span>${answered ? ` · ${esc(it.example.m)}` : ''}</div>` : '';
  const revealed = (kanji ? !toKanji() : toVietnamese) ? it.read : it.word;
  const sub = answered ? `<div class="read">${esc(revealed)}</div>${hint ? `<div class="hv">${esc(hint)}</div>` : ''}${kanji ? `<div class="qexample">${esc(it.vi)}</div>` : ''}`
    : (!kanji && !toVietnamese && it.hv ? `<div class="hv">${esc(it.hv)}</div>` : '');
  const showSpeaker = kanji ? supportsSpeech && answered : !listening && (!isEnglish || toVietnamese || answered);
  const japaneseOptions = kanji || (!toVietnamese && !isEnglish);
  return `<div class="qhead"><span>Câu ${Q.i + 1} / ${Q.qs.length}</span><span class="sc">✓ ${Q.score}</span></div>
    <div class="bar" style="margin-bottom:14px"><i style="width:${Q.i / Q.qs.length * 100}%"></i></div>
    <div class="qcard"><div class="tag">${esc(it.tag)}</div>${instruction}${prompt}<div class="sub">${sub}${example}</div>
      ${showSpeaker ? '<button class="nb ico spk" id="qspk" title="Phát âm">🔊</button>' : ''}</div>
    <div class="opts">${q.opts.map((o, i) => {
      const cls = answered ? (i === q.ans ? 'right' : i === q.picked ? 'wrong' : '') : '';
      return `<button class="opt ${cls}" data-pick="${i}" ${answered ? 'disabled' : ''}><span class="n">${i + 1}</span><span class="x ${japaneseOptions ? 'jp' : ''}" ${japaneseOptions ? 'lang="ja"' : !toVietnamese && isEnglish ? 'lang="en"' : ''}>${esc(o)}</span></button>`;
    }).join('')}</div>
    ${answered ? `<div class="fb">${q.picked === q.ans ? '✅ <b>Chính xác!</b>' : `❌ Đáp án đúng: <b>${esc(q.opts[q.ans])}</b>`}</div>
      <div class="nav"><button class="nb gold" id="qnext">${Q.i + 1 < Q.qs.length ? 'Câu tiếp →' : 'Xem kết quả'}</button></div>` : ''}
    <div class="keys"><kbd>1</kbd>–<kbd>4</kbd> chọn đáp án · <kbd>Enter</kbd> câu tiếp</div>`;
}
function pick(i){
  const Q = S.quiz, q = Q?.qs[Q.i];
  if(!q || q.picked != null || Q.done || i < 0 || i >= q.opts.length) return;
  q.picked = i;
  if(i === q.ans) Q.score++;
  if(!isKanjiItem(q.item) && S.qdir === forward) speak(q.item.speech || q.item.word);
  render();
}
function nextQ(){
  const Q = S.quiz; if(!Q || Q.qs[Q.i].picked == null) return;
  if(Q.i + 1 < Q.qs.length) Q.i++; else Q.done = true;
  render();
}

/* ---------- main render ---------- */
function render(){
  renderSub();
  const st = $('#stage');
  st.innerHTML = S.mode === 'card' ? renderCard() : S.mode === 'list' ? renderList() : renderQuiz();
  if(S.mode === 'list'){
    const cur = st.querySelector('.li.cur');
    if(cur && !S._listScrolled){ cur.scrollIntoView({block:'center'}); S._listScrolled = true; }
  }
}
const resetCard = () => { S.idx = 0; S.flip = false; S._listScrolled = false; };
const resetQuiz = () => { S.quiz = null; };

/* ---------- events ---------- */
document.addEventListener('click', e => {
  const t = e.target;
  const m = t.closest('#modes button');
  if(m){ S.mode = m.dataset.m; S.ddOpen = false; S._listScrolled = false; saveState(); render(); return; }
  if(t.closest('#ddb')){ S.ddOpen = !S.ddOpen; renderSub(); return; }
  if(S.ddOpen && !t.closest('.dd')){
    S.ddOpen = false;
    $('#ddp')?.remove();
    $('#ddb').setAttribute('aria-expanded', 'false');
  }
  const dda = t.closest('[data-dd]');
  if(dda){
    const u = UNITS[S.type];
    S.units[S.type] = dda.dataset.dd === 'all' ? u.map(x => x.id) : dda.dataset.dd === 'none' ? [] : u.filter(x => x.cards.some(c => !known.has(c.id))).map(x => x.id);
    if(isEnglish && dda.dataset.dd === 'new') S.onlyNew = true;
    return setScope();
  }
  if(t.closest('#rev')){ S.reverse = !S.reverse; S.flip = false; saveState(); render(); return; }
  if(t.closest('#shuf')){ S.shuffled = !S.shuffled; S.order = null; resetCard(); render(); return; }
  if(t.closest('[data-pick-first]')){ S.units[S.type] = [UNITS[S.type][0].id]; return setScope(); }
  if(t.closest('[data-go-quiz]')){ S.mode = 'quiz'; resetQuiz(); saveState(); render(); return; }
  if(t.closest('#fc')){ S.flip = !S.flip; $('#fc').classList.toggle('flip', S.flip); return; }
  if(t.closest('#prev')) return go(-1);
  if(t.closest('#next')) return go(1);
  if(t.closest('#know')) return toggleKnown();
  if(t.closest('#spk')){ const c = activeCards()[S.idx]; c && speak(speakText(c)); return; }
  const tog = t.closest('[data-tog]');
  if(tog){ e.stopPropagation(); const id = tog.dataset.tog; known.has(id) ? known.delete(id) : known.add(id); saveKnown(); render(); return; }
  const j = t.closest('[data-jump]');
  if(j){ S.idx = +j.dataset.jump; S.flip = false; S.mode = 'card'; saveState(); render(); window.scrollTo(0, 0); return; }
  const qd = t.closest('[data-qdir]');
  if(qd){
    if(S.type === 'kanji'){
      S.qkanjiDir = qd.dataset.qdir;
      store.set(pref('qkanji-dir'), S.qkanjiDir);
    } else {
      S.qdir = qd.dataset.qdir;
      store.set(pref('qdir'), S.qdir);
    }
    render();
    return;
  }
  const qk = t.closest('[data-qk]'); if(qk){ S.qkanji = qk.dataset.qk; store.set(pref('qkanji'), S.qkanji); render(); return; }
  const qc = t.closest('[data-qc]'); if(qc){ S.qcount = +qc.dataset.qc; store.set(pref('qcount'), S.qcount); render(); return; }
  if(t.closest('#qstart') || t.closest('#qagain')) return startQuiz();
  if(t.closest('#qwrong')) return startQuiz(S.quiz.qs.filter(q => q.picked !== q.ans).map(q => q.item));
  if(t.closest('#qsetup')){ resetQuiz(); render(); return; }
  const pk = t.closest('[data-pick]'); if(pk) return pick(+pk.dataset.pick);
  if(t.closest('#qnext')) return nextQ();
  if(t.closest('#qspk')){
    const q = S.quiz?.qs[S.quiz.i];
    if(q && isKanjiItem(q.item)){
      if(q.picked != null) speak(q.item.read);
    } else if(q) speak(q.item.speech || q.item.word);
    return;
  }
});
document.addEventListener('change', e => {
  const t = e.target;
  if(t.id === 'type'){ S.type = t.value; S.ddOpen = false; S.order = null; S.search = ''; return setScope(); }
  if(t.id === 'onlyNew'){ S.onlyNew = t.checked; return setScope(); }
  if(t.dataset.u){
    const id = +t.dataset.u, cur = new Set(selUnits());
    t.checked ? cur.add(id) : cur.delete(id);
    S.units[S.type] = UNITS[S.type].map(u => u.id).filter(x => cur.has(x));
    return setScope();
  }
});
document.addEventListener('input', e => {
  if(e.target.id === 'search'){
    S.search = e.target.value;
    const pos = e.target.selectionStart;
    render();
    const s = $('#search'); s.focus(); s.setSelectionRange(pos, pos);
  }
});
function go(d){
  const n = activeCards().length;
  const i = Math.max(0, Math.min(n - 1, S.idx + d));
  if(i === S.idx) return;
  S.idx = i; S.flip = false; render();
}
function toggleKnown(){
  const c = activeCards()[S.idx]; if(!c) return;
  if(known.has(c.id)) known.delete(c.id); else known.add(c.id);
  saveKnown();
  if(S.onlyNew && known.has(c.id)){ S.flip = false; } else if(known.has(c.id) && S.idx < activeCards().length - 1){ S.idx++; S.flip = false; }
  render();
}
document.addEventListener('keydown', e => {
  if(e.target.matches('input,select,textarea,a[href]') || e.metaKey || e.ctrlKey || e.altKey) return;
  if(e.key === 'Escape' && S.ddOpen){ S.ddOpen = false; renderSub(); return; }
  if(e.target.matches('button') && ['Enter', ' '].includes(e.key)) return;
  if(S.mode === 'card'){
    if(e.key === ' '){ e.preventDefault(); const fc = $('#fc'); if(fc){ S.flip = !S.flip; fc.classList.toggle('flip', S.flip); } }
    else if(e.key === 'ArrowRight') go(1);
    else if(e.key === 'ArrowLeft') go(-1);
    else if(/^[mM]$/.test(e.key)) toggleKnown();
    else if(/^[sS]$/.test(e.key)){ const c = activeCards()[S.idx]; c && speak(speakText(c)); }
    else if(/^[rR]$/.test(e.key)){ S.reverse = !S.reverse; S.flip = false; saveState(); render(); }
  } else if(S.mode === 'quiz' && S.quiz && !S.quiz.done){
    const k = {'1':0, '2':1, '3':2, '4':3, a:0, b:1, c:2, d:3}[e.key.toLowerCase()];
    if(k != null) pick(k);
    else if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); nextQ(); }
  }
});
// swipe on flashcard
let sx = null, sy = null;
document.addEventListener('touchstart', e => { if(e.target.closest('#fc')){ sx = e.touches[0].clientX; sy = e.touches[0].clientY; } }, {passive:true});
document.addEventListener('touchend', e => {
  if(sx == null) return;
  const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy; sx = null;
  if(Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5){ go(dx < 0 ? 1 : -1); }
}, {passive:true});

if(isEnglish){
  applyEnglishRoute();
  window.addEventListener('hashchange', () => { applyEnglishRoute(); render(); });
}
render();
if('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register(workerUrl).catch(() => {});
})();
