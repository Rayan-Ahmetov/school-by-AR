const APP_VERSION='22';
const DB_VERSION='7';
const STORAGE_KEY='ege_progress_v1';
const TOPIC_STATS_KEY='topic_stats_v1';
const VARIANT_KEY='variant_saved_v1';
const DEV_KEY='dev_data_v1';
const DEV_ON_KEY='dev_on_v1';
const VOWELS=new Set('аеёиоуыэюя'.split(''));
const FORMULA_SUBJECTS=new Set(['math','physics','chemistry','biology','informatics']);
const MIX_SUBJECTS=new Set(['math','physics']);
const POS_MAP={'Сущ.':'Существительное','Сущ':'Существительное','Прил.':'Прилагательное','Прил':'Прилагательное','Глаг.':'Глагол','Глаг':'Глагол','Прич.':'Причастие','Прич':'Причастие','Деепр.':'Деепричастие','Деепр':'Деепричастие','Нареч.':'Наречие','Нареч':'Наречие'};
function posFull(p){return POS_MAP[p]||p||'Другое';}

let SUBJECTS=[],WORDS=[],BASE_SUBJECTS=[],BASE_WORDS=[],progress={correct:{},wrong:{},total:0},topicStats={};
let currentSubject=null,currentTopic=null,currentTab='rule',currentView='home';
let selectedGrades=new Set(),selectedExams=new Set();
let keyHandler=null,variantFilterSubject=null,lastShownId=null;
let devOn=loadJSON(DEV_ON_KEY,false);
let mixContext=null;
const $=id=>document.getElementById(id);

function loadJSON(k,d){try{const s=localStorage.getItem(k);if(s)return JSON.parse(s);}catch(e){}return d;}
function saveJSON(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch(e){}}
function loadProgress(){return loadJSON(STORAGE_KEY,{correct:{},wrong:{},total:0});}
function saveProgress(){saveJSON(STORAGE_KEY,progress);}
function saveTopicVisit(id,result){if(!id)return;const s=topicStats[id]||{};s.last=new Date().toISOString();if(result)s.lastResult=result;topicStats[id]=s;saveJSON(TOPIC_STATS_KEY,topicStats);}
function esc(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');}
function toast(msg){const t=document.createElement('div');t.className='dev-toast';t.textContent=msg;document.body.appendChild(t);setTimeout(()=>t.remove(),2200);}
function uid(prefix){return (prefix||'id')+'_'+Date.now().toString(36)+'_'+Math.random().toString(36).slice(2,6);}

function replaceCmd(str,cmd,builder){
  let out='',i=0;
  while(i<str.length){
    if(str.startsWith('\\'+cmd+'{',i)){
      let start=i+cmd.length+2,depth=1,j=start;
      while(j<str.length&&depth>0){if(str[j]==='{')depth++;else if(str[j]==='}')depth--;j++;}
      const a=str.slice(start,j-1);
      if(cmd==='frac'&&str[j]==='{'){
        let s2=j+1,d2=1,k=s2;
        while(k<str.length&&d2>0){if(str[k]==='{')d2++;else if(str[k]==='}')d2--;k++;}
        out+=builder(a,str.slice(s2,k-1));i=k;
      }else{out+=builder(a);i=j;}
    }else out+=str[i++];
  }
  return out;
}
function fmtRaw(t,formula){
  const g={
    Delta:'Δ',Omega:'Ω',Sigma:'Σ',Pi:'Π',Lambda:'Λ',
    alpha:'α',beta:'β',gamma:'γ',delta:'δ',epsilon:'ε',varepsilon:'ε',
    zeta:'ζ',eta:'η',theta:'θ',vartheta:'ϑ',iota:'ι',kappa:'κ',
    lambda:'λ',mu:'μ',nu:'ν',xi:'ξ',pi:'π',rho:'ρ',sigma:'σ',tau:'τ',
    upsilon:'υ',phi:'φ',varphi:'φ',chi:'χ',psi:'ψ',omega:'ω'
  };
  const ops={
    cdot:'·',times:'×',div:'÷',pm:'±',mp:'∓',approx:'≈',neq:'≠',
    leq:'≤',geq:'≥',lt:'<',gt:'>',infty:'∞',partial:'∂',degree:'°',circ:'°',
    Rightarrow:'⇒',Leftrightarrow:'⇔',rightarrow:'→',leftarrow:'←',to:'→',
    uparrow:'↑',downarrow:'↓',dots:'…',ldots:'…',
    int:'∫',oint:'∮',sum:'Σ',prod:'Π'
  };
  t=t.replace(/\\(Delta|Omega|Sigma|Pi|Lambda|alpha|beta|gamma|delta|epsilon|varepsilon|zeta|eta|theta|vartheta|iota|kappa|lambda|mu|nu|xi|pi|rho|sigma|tau|upsilon|phi|varphi|chi|psi|omega)/g,(m,k)=>g[k]||m);
  t=t.replace(/\\(cdot|times|div|pm|mp|approx|neq|leq|geq|lt|gt|infty|partial|degree|circ|Rightarrow|Leftrightarrow|rightarrow|leftarrow|to|uparrow|downarrow|dots|ldots|int|oint|sum|prod)/g,(m,k)=>ops[k]||m);
  t=t.replace(/\\sin/g,'sin').replace(/\\cos/g,'cos').replace(/\\tan/g,'tan').replace(/\\log/g,'log').replace(/\\lim/g,'lim');
  t=t.replace(/\\int_\{([^{}]+)\}\^\{([^{}]+)\}/g,'∫<sub>$1</sub><sup>$2</sup>');
  t=t.replace(/\\int_([A-Za-z0-9])\^([A-Za-z0-9])/g,'∫<sub>$1</sub><sup>$2</sup>');
  t=t.replace(/\\sum_\{([^{}]+)\}\^\{([^{}]+)\}/g,'Σ<sub>$1</sub><sup>$2</sup>');
  t=t.replace(/\\sqrt\[([^\]]+)\]\{([^{}]+)\}/g,(m,n,a)=>'<sup>'+fmtRaw(n,formula)+'</sup>√<span class="sqrt">' + fmtRaw(a,formula) + '</span>');
  t=replaceCmd(t,'frac',(a,b)=>'<span class="frac"><span class="num">'+fmtRaw(a,formula)+'</span><span class="den">'+fmtRaw(b,formula)+'</span></span>');
  t=replaceCmd(t,'sqrt',a=>'<span class="sqrt">√<span class="sqrt-in">'+fmtRaw(a,formula)+'</span></span>');
  t=replaceCmd(t,'vec',a=>'<span class="vec">'+fmtRaw(a,formula)+'</span>');
  t=t.replace(/_\{([^{}]+)\}/g,'<sub>$1</sub>');
  t=t.replace(/\^\{([^{}]+)\}/g,'<sup>$1</sup>');
  t=t.replace(/\^(\d+)/g,'<sup>$1</sup>');
  if(formula)t=t.replace(/_([0-9a-zA-Zа-яА-Я])/g,'<sub>$1</sub>');
  t=t.replace(/(^|[\s(])(\d+)\s*\/\s*(\d+)(?=$|[\s).,;:!?])/g,'$1<span class="frac"><span class="num">$2</span><span class="den">$3</span></span>');
  return t;
}
function isFormulaCtx(task){if(task&&task.subjectId)return FORMULA_SUBJECTS.has(task.subjectId);return currentSubject&&FORMULA_SUBJECTS.has(currentSubject.id);}
function fmt(s,task){let t=esc(String(s));t=t.replace(/\*\*(.+?)\*\*/g,'<strong>$1</strong>');return fmtRaw(t,isFormulaCtx(task));}
function parseTopicMeta(t){let name=t.name||'';let examTask=t.exam_task;const m=name.match(/^(ЕГЭ|ОГЭ)\s*([0-9]+(?:[–\-/][0-9]+)?)[.\s]+(.+)$/);if(m){examTask=m[2];name=m[2]+'. '+m[3];}else if(name.startsWith('ОГЭ. ')){name=name.slice(5);}return{name,examTask};}

function getTasks(topic,subjectId){
  if(!topic)return[];
  const sid=subjectId||(currentSubject?currentSubject.id:null);
  if(topic.type==='stress')return WORDS.map(w=>({id:'stress::'+w.word,progressKey:w.word,topicId:topic.id,type:'stress',word:w.word,stress_idx:w.stress_idx,clarify:w.clarify||'',pos:posFull(w.pos),rule:w.rule||'исключение',explain:w.explain||'',subjectId:sid}));
  if(topic.type==='input')return (topic.tasks||[]).map((t,i)=>({id:topic.id+'::i'+(t.prompt||i),progressKey:topic.id+'::i'+(t.prompt||i),topicId:topic.id,type:'input',prompt:t.prompt||'',answer:String(t.answer||''),accept:t.accept||[],note:t.note||'',explain:t.explain||'',rule:topic.rule_text||'',subjectId:sid}));
  return (topic.tasks||[]).map((t,i)=>({id:topic.id+'::'+(t.prompt||i),progressKey:topic.id+'::'+(t.prompt||i),topicId:topic.id,type:'orthography',prompt:t.prompt||'',options:t.options||[],answer:t.answer,note:t.note||'',explain:t.explain||'',rule:topic.rule_text||'',subjectId:sid}));
}
function taskCount(t){if(t.type==='stress')return WORDS.length;return (t.tasks||[]).length;}
function topicMatches(t){if(selectedGrades.size&&!selectedGrades.has(String(t.grade)))return false;if(selectedExams.size&&!selectedExams.has(t.exam))return false;return true;}

function buildMix(subjectId){
  const subj=SUBJECTS.find(s=>s.id===subjectId);
  if(!subj)return null;
  const quizTopics=subj.topics.filter(t=>/^зач[её]т/i.test(t.name||''));
  if(!quizTopics.length)return null;
  const tasks=[];
  quizTopics.forEach(t=>{getTasks(t,subj.id).forEach(q=>{q.topicName=t.name;tasks.push(q);});});
  const ruleLines=['Все формулы по предмету «'+subj.name+'»:'];
  quizTopics.forEach(t=>{if(t.rule_text)ruleLines.push('• '+t.name.replace(/^Зачёт[^:]*:\s*/i,''));});
  return{id:'mix_'+subj.id,name:'Все формулы (микс) — '+subj.name,grade:'10-11',exam:'ЕГЭ',type:'orthography',rule_text:ruleLines.join('\n'),tasks,quizCount:quizTopics.length};
}
function isMixTopic(t){return t&&t.id&&t.id.startsWith('mix_');}

async function init(){
  progress=loadProgress();
  topicStats=loadJSON(TOPIC_STATS_KEY,{});
  history.replaceState({view:'home'},'');
  let idx;
  try{
    const r=await fetch('data/subjects.json');
    if(!r.ok)throw new Error('subjects.json');
    idx=await r.json();
  }catch(e){
    $('subjectsList').innerHTML='<div class="search-item">Не удалось загрузить data/subjects.json: '+esc(e.message)+'</div>';
    return;
  }
  const results=await Promise.allSettled((idx.subjects||[]).map(async s=>{
    const sr=await fetch(s.file);
    if(!sr.ok)throw new Error(s.file);
    const sj=await sr.json();
    return {...s,topics:sj.topics||[]};
  }));
  BASE_SUBJECTS=results.filter(r=>r.status==='fulfilled').map(r=>r.value);
  try{
    const wr=await fetch('words.json');
    const wj=wr.ok?await wr.json():{words:[]};
    BASE_WORDS=wj.words||[];
  }catch(e){BASE_WORDS=[];}
  applyDevData();
  bindGlobal();
  renderState({view:'home'});
  if(devOn){const w=$('devBtnWrap');if(w)w.classList.remove('hidden');}
}

function applyDevData(){
  const dev=loadJSON(DEV_KEY,null);
  if(dev&&dev.subjects){SUBJECTS=dev.subjects;WORDS=dev.words||BASE_WORDS;}
  else{SUBJECTS=JSON.parse(JSON.stringify(BASE_SUBJECTS));WORDS=JSON.parse(JSON.stringify(BASE_WORDS));}
}
function persistDevData(){saveJSON(DEV_KEY,{subjects:SUBJECTS,words:WORDS});}
function resetDevData(){localStorage.removeItem(DEV_KEY);SUBJECTS=JSON.parse(JSON.stringify(BASE_SUBJECTS));WORDS=JSON.parse(JSON.stringify(BASE_WORDS));}

function bindGlobal(){
  document.querySelectorAll('[data-back]').forEach(b=>b.addEventListener('click',()=>history.back()));
  $('gradeChips').addEventListener('click',e=>{const b=e.target.closest('.chip');if(!b)return;const v=b.dataset.grade;if(v==='all')selectedGrades.clear();else selectedGrades.has(v)?selectedGrades.delete(v):selectedGrades.add(v);updateChips($('gradeChips'),'grade',selectedGrades);replaceHome();});
  $('examChips').addEventListener('click',e=>{const b=e.target.closest('.chip');if(!b)return;const v=b.dataset.exam;if(v==='all')selectedExams.clear();else selectedExams.has(v)?selectedExams.delete(v):selectedExams.add(v);updateChips($('examChips'),'exam',selectedExams);replaceHome();});
  $('searchInput').addEventListener('input',onSearch);
  document.querySelectorAll('.ttab').forEach(tab=>tab.addEventListener('click',()=>{document.querySelectorAll('.ttab').forEach(t=>t.classList.remove('active'));tab.classList.add('active');currentTab=tab.dataset.tab;renderTab();}));
  document.querySelectorAll('.dtab').forEach(tab=>tab.addEventListener('click',()=>{document.querySelectorAll('.dtab').forEach(t=>t.classList.remove('active'));tab.classList.add('active');renderDevTab(tab.dataset.dtab);}));
  $('devBtn').addEventListener('click',()=>navigate({view:'dev'}));
  const ver=$('appVersion');
  if(ver){let clicks=0,timer=null;ver.addEventListener('click',()=>{clicks++;clearTimeout(timer);timer=setTimeout(()=>clicks=0,1200);if(clicks>=5){clicks=0;devOn=true;saveJSON(DEV_ON_KEY,true);$('devBtnWrap').classList.remove('hidden');toast('Режим разработчика включён');}});}
  const ht=$('homeTitle');
  if(ht){let pressTimer=null;ht.addEventListener('touchstart',()=>{pressTimer=setTimeout(()=>{devOn=true;saveJSON(DEV_ON_KEY,true);$('devBtnWrap').classList.remove('hidden');toast('Режим разработчика включён');},900);});ht.addEventListener('touchend',()=>clearTimeout(pressTimer));ht.addEventListener('touchcancel',()=>clearTimeout(pressTimer));}
  window.addEventListener('popstate',e=>renderState(e.state||{view:'home'}));
  document.addEventListener('keydown',e=>{
    const tag=(document.activeElement&&document.activeElement.tagName)||'';
    if(tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT'){if(e.key==='Escape')document.activeElement.blur();return;}
    if(e.key==='Escape'){if(currentView!=='home'){e.preventDefault();history.back();}return;}
    if(keyHandler)keyHandler(e);
  });
}
function updateChips(c,a,set){c.querySelectorAll('.chip').forEach(x=>{const v=x.dataset[a];x.classList.toggle('active',v==='all'?set.size===0:set.has(v));});}
function replaceHome(){if(currentView==='home')history.replaceState({view:'home'},'');renderState({view:'home'});}
function navigate(st){history.pushState(st,'');renderState(st);}
function showScreen(id){document.querySelectorAll('.screen').forEach(s=>s.classList.toggle('active',s.id===id));}

function renderState(st){
  const s=st||{view:'home'};keyHandler=null;currentView=s.view;
  if(s.view==='mix'){const subj=SUBJECTS.find(x=>x.id===s.subjectId);const mix=buildMix(s.subjectId);if(subj&&mix){mixContext={subjectId:s.subjectId};currentSubject=subj;currentTopic=mix;currentTab='rule';showScreen('topicScreen');$('topicTitle').textContent=mix.name;document.querySelectorAll('.ttab').forEach(t=>t.classList.toggle('active',t.dataset.tab==='rule'));renderTab();return;}}
  mixContext=null;
  if(s.view==='topic'){const subj=SUBJECTS.find(x=>x.id===s.subjectId);const topic=subj&&subj.topics.find(x=>x.id===s.topicId);if(subj&&topic){currentSubject=subj;currentTopic=topic;currentTab='rule';saveTopicVisit(topic.id);showScreen('topicScreen');$('topicTitle').textContent=parseTopicMeta(topic).name;document.querySelectorAll('.ttab').forEach(t=>t.classList.toggle('active',t.dataset.tab==='rule'));renderTab();return;}}
  if(s.view==='subject'){const subj=SUBJECTS.find(x=>x.id===s.subjectId);if(subj){currentSubject=subj;showScreen('subjectScreen');$('subjectTitle').textContent=subj.name;renderSubject(subj);return;}}
  if(s.view==='variant'){if(s.subjectId){const subj=SUBJECTS.find(x=>x.id===s.subjectId);if(subj)currentSubject=subj;}showScreen('variantScreen');renderVariantBuilder(s.subjectId||null);return;}
  if(s.view==='dev'){showScreen('devScreen');renderDevTab('topic');document.querySelectorAll('.dtab').forEach(t=>t.classList.toggle('active',t.dataset.dtab==='topic'));return;}
  showScreen('homeScreen');renderHome();
  updateChips($('gradeChips'),'grade',selectedGrades);updateChips($('examChips'),'exam',selectedExams);
}

function renderHome(){
  const box=$('subjectsList');box.innerHTML='';
  const mixes=[];MIX_SUBJECTS.forEach(sid=>{const m=buildMix(sid);if(m&&m.tasks.length)mixes.push({sid,subj:SUBJECTS.find(s=>s.id===sid),mix:m});});
  let qCount=0;SUBJECTS.forEach(s=>s.topics.forEach(t=>{if(topicMatches(t)&&/^зач[её]т/i.test(t.name))qCount++;}));
  if(qCount||mixes.length){
    const qc=document.createElement('div');qc.className='subject-card';
    qc.innerHTML='<div class="subject-icon">🏆</div><div><div class="subject-name">Зачёты</div><div class="subject-topics">Зачётов: '+qCount+' · миксов: '+mixes.length+'</div></div>';
    qc.addEventListener('click',()=>{
      box.innerHTML='';const back=document.createElement('div');back.className='search-item';back.innerHTML='<div class="t-name">← Назад к предметам</div>';back.addEventListener('click',()=>renderHome());box.appendChild(back);
      mixes.forEach(({sid,subj,mix})=>{const i=document.createElement('div');i.className='search-item';i.innerHTML='<div class="t-name">📚 Все формулы (микс) — '+esc(subj?subj.name:'')+'</div><div class="t-sub">Вопросов: '+mix.tasks.length+' · тем: '+mix.quizCount+'</div>';i.addEventListener('click',()=>navigate({view:'mix',subjectId:sid}));box.appendChild(i);});
      SUBJECTS.forEach(subj=>{const quiz=subj.topics.filter(t=>topicMatches(t)&&/^зач[её]т/i.test(t.name));if(!quiz.length)return;const head=document.createElement('div');head.className='variant-subject';head.textContent=(subj.icon||'📚')+' '+subj.name;box.appendChild(head);quiz.forEach(t=>{const i=document.createElement('div');i.className='search-item';i.innerHTML='<div class="t-name">'+esc(parseTopicMeta(t).name)+'</div><div class="t-sub">'+esc(t.exam||'')+' · заданий: '+taskCount(t)+'</div>';i.addEventListener('click',()=>navigate({view:'topic',subjectId:subj.id,topicId:t.id}));box.appendChild(i);});});
    });
    box.appendChild(qc);
  }
  let total=0;SUBJECTS.forEach(subj=>{const f=subj.topics.filter(topicMatches);if(!f.length)return;total+=f.length;const c=document.createElement('div');c.className='subject-card';c.innerHTML='<div class="subject-icon">'+(subj.icon||'📚')+'</div><div><div class="subject-name">'+esc(subj.name)+'</div><div class="subject-topics">Тем: '+f.length+' · заданий: '+f.reduce((a,t)=>a+taskCount(t),0)+'</div></div>';c.addEventListener('click',()=>navigate({view:'subject',subjectId:subj.id}));box.appendChild(c);});
  if(!total){const m=document.createElement('div');m.className='search-item';m.textContent='Нет тем под выбранные фильтры';box.appendChild(m);}
  const av=$('appVersion');if(av)av.textContent='Версия '+APP_VERSION+'.'+DB_VERSION;
}

function onSearch(){
  const q=$('searchInput').value.trim().toLowerCase();const box=$('subjectsList'),resBox=$('searchResults');
  if(!q){box.classList.remove('hidden');resBox.classList.add('hidden');return;}
  box.classList.add('hidden');resBox.classList.remove('hidden');resBox.innerHTML='';
  const res=[];SUBJECTS.forEach(s=>s.topics.forEach(t=>{if(!topicMatches(t))return;if(t.name.toLowerCase().includes(q)||s.name.toLowerCase().includes(q))res.push({s,t});}));
  if(!res.length){resBox.innerHTML='<div class="search-item">Ничего не найдено</div>';return;}
  res.forEach(({s,t})=>{const i=document.createElement('div');i.className='search-item';const m=parseTopicMeta(t);i.innerHTML='<div class="t-name">'+esc(m.name)+'</div><div class="t-sub">'+esc(s.name)+' · '+(m.examTask?'задание '+esc(m.examTask)+' ':'')+esc(t.exam||'')+' · '+(t.grade?esc(t.grade)+' класс':'')+'</div>';i.addEventListener('click',()=>navigate({view:'topic',subjectId:s.id,topicId:t.id}));resBox.appendChild(i);});
}

function renderSubject(subj){
  const box=$('subjectContent');box.innerHTML='';
  if(MIX_SUBJECTS.has(subj.id)){const mix=buildMix(subj.id);if(mix&&mix.tasks.length){const mb=document.createElement('button');mb.className='variant-cta';mb.style.marginTop='0';mb.innerHTML='📚 Все формулы (микс)<small>все темы-зачёты вперемешку · вопросов: '+mix.tasks.length+'</small>';mb.addEventListener('click',()=>navigate({view:'mix',subjectId:subj.id}));box.appendChild(mb);}}
  const btn=document.createElement('button');btn.className='variant-cta';btn.style.marginTop='8px';btn.innerHTML='🎯 Собрать вариант по предмету<small>выберите темы и количество заданий</small>';btn.addEventListener('click',()=>navigate({view:'variant',subjectId:subj.id}));box.appendChild(btn);
  const list=document.createElement('div');list.className='search-results';list.style.marginTop='12px';const f=subj.topics.filter(topicMatches);if(!f.length)list.innerHTML='<div class="search-item">Нет тем</div>';
  f.forEach(t=>{const m=parseTopicMeta(t);const stat=topicStats[t.id];let extra='';if(stat){const d=new Date(stat.last);const dd=String(d.getDate()).padStart(2,'0');const mm=String(d.getMonth()+1).padStart(2,'0');extra+=' · был: '+dd+'.'+mm+'.'+d.getFullYear();if(stat.lastResult)extra+=' · результат: '+stat.lastResult;}const i=document.createElement('div');i.className='search-item';i.innerHTML='<div class="t-name">'+esc(m.name)+'</div><div class="t-sub">'+(m.examTask?'задание '+esc(m.examTask)+' ':'')+esc(t.exam||'')+(t.grade?' · '+esc(t.grade)+' класс':'')+' · заданий: '+taskCount(t)+esc(extra)+'</div>';i.addEventListener('click',()=>navigate({view:'topic',subjectId:subj.id,topicId:t.id}));list.appendChild(i);});
  box.appendChild(list);
}

function renderTab(){$('topicContent').innerHTML='';keyHandler=null;if(currentTab==='rule')renderRule();else if(currentTab==='trainer')renderTrainer();else renderTest();}

function renderRule(){
  const card=document.createElement('div');card.className='rule-card';const header=document.createElement('div');header.className='rule-header';
  const title=document.createElement('div');title.className='rule-title';title.textContent=currentTopic.name;
  const badges=document.createElement('div');badges.className='rule-badges';
  if(currentTopic.exam)badges.innerHTML+='<span class="badge">'+esc(currentTopic.exam)+'</span>';
  if(currentTopic.grade)badges.innerHTML+='<span class="badge badge-soft">'+esc(currentTopic.grade)+' кл.</span>';
  header.append(title,badges);card.appendChild(header);
  const body=document.createElement('div');body.className='rule-body';
  const lines=(currentTopic.rule_text||'Правило пока не добавлено.').split('\n').map(x=>x.trim()).filter(Boolean);
  lines.forEach(line=>{const html=fmt(line);if(line.startsWith('• ')||line.startsWith('- ')){const d=document.createElement('div');d.className='rule-li';d.innerHTML='<span class="rule-dot">•</span><span>'+html.replace(/^[•\-]\s*/,'')+'</span>';body.appendChild(d);}else if(line.startsWith('! ')){const d=document.createElement('div');d.className='rule-exception';d.innerHTML='<span class="rule-box-icon">⚠️</span><div>'+html.replace(/^!\s*/,'')+'</div>';body.appendChild(d);}else if(line.startsWith('= ')||/^Примеры?:/i.test(line)){const d=document.createElement('div');d.className='rule-example';const clean=line.startsWith('= ')?html.replace(/^=\s*/,''):html;d.innerHTML='<span class="rule-box-icon">📌</span><div>'+clean+'</div>';body.appendChild(d);}else{const p=document.createElement('p');p.className='rule-p';p.innerHTML=html;body.appendChild(p);}});
  card.appendChild(body);$('topicContent').appendChild(card);
}

function normalizeAnswer(s){
  let t=String(s==null?'':s).trim().replace(/\s+/g,'').replace(',','.').replace(/^\+/,'');
  if(/^[+-]?\d+(\.\d+)?$/.test(t)){const num=parseFloat(t);if(!isNaN(num))return String(num);}
  return t.replace(/^0+(?=\d)/,'');
}
function checkInputAnswer(task,userRaw){
  const user=normalizeAnswer(userRaw);
  if(/^\d+\/\d+$/.test(user))return{ok:false,msg:'Запишите ответ десятичной дробью, например 0.5'};
  if(user==='')return{ok:false,msg:'Введите ответ'};
  const variants=[task.answer,...(task.accept||[])];
  for(const v of variants){if(normalizeAnswer(v)===user)return{ok:true};}
  return{ok:false};
}

function renderTaskCard(card,task,onPick,keyMap){
  card.innerHTML='';keyMap.length=0;
  if(task.type==='stress'){
    const wEl=document.createElement('div');wEl.className='word';wEl.textContent=task.word;
    const cl=document.createElement('div');cl.className='clarify';cl.textContent=task.clarify||'';
    const letters=document.createElement('div');letters.className='letters';
    const len=task.word.length;if(len>12)letters.classList.add('xs');else if(len>9)letters.classList.add('sm');else if(len>7)letters.classList.add('md');
    task.word.split('').forEach((ch,i)=>{const sp=document.createElement('span');sp.className='letter';sp.textContent=ch;if(VOWELS.has(ch.toLowerCase())){sp.classList.add('vowel');sp.dataset.idx=String(i);const num=document.createElement('span');num.className='keynum';num.textContent=String(keyMap.length+1);sp.appendChild(num);sp.addEventListener('click',()=>onPick(i));keyMap.push(i);}else sp.classList.add('consonant');letters.appendChild(sp);});
    card.append(wEl,cl,letters);
  }else if(task.type==='input'){
    const p=document.createElement('div');p.className='ortho-prompt';p.innerHTML=fmt(task.prompt,task);
    const row=document.createElement('div');row.className='input-row';
    const inp=document.createElement('input');inp.type='text';inp.className='input-answer';inp.placeholder='ответ (целое или десятичное)';inp.inputMode='decimal';
    const btn=document.createElement('button');btn.className='ortho-option';btn.textContent='Проверить';
    row.append(inp,btn);card.append(p,row);
    task._input=inp;task._btn=btn;
    btn.addEventListener('click',()=>onPick(inp.value));
    inp.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();onPick(inp.value);}});
  }else{
    const p=document.createElement('div');p.className='ortho-prompt';p.innerHTML=fmt(task.prompt,task);
    const opts=document.createElement('div');opts.className='ortho-options';
    const shuffled=[...task.options].sort(()=>Math.random()-0.5);
    shuffled.forEach((opt,idx)=>{const b=document.createElement('button');b.className='ortho-option';b.dataset.raw=opt;b.innerHTML='<span class="keynum">'+(idx+1)+'</span>'+fmt(opt,task);b.addEventListener('click',()=>onPick(opt));opts.appendChild(b);keyMap.push(opt);});
    card.append(p,opts);
  }
}
function applyTaskResult(card,task,chosen,ok){
  if(task.type==='stress'){card.querySelectorAll('.letter.vowel').forEach(el=>{const i=+el.dataset.idx;el.classList.add('disabled');if(i===task.stress_idx)el.classList.add('correct');if(i===chosen&&!ok)el.classList.add('wrong');});}
  else if(task.type==='input'){
    if(task._input){task._input.disabled=true;task._input.classList.add(ok?'correct':'wrong');}
    if(task._btn){task._btn.disabled=true;task._btn.style.opacity='.5';}
  }else{card.querySelectorAll('.ortho-option').forEach(b=>{if(b.dataset.raw===String(task.answer))b.classList.add('correct');else if(b.dataset.raw===String(chosen)&&!ok)b.classList.add('wrong');});}
}
function correctAnswerText(task){
  if(task.type==='stress')return task.word.slice(0,task.stress_idx)+task.word[task.stress_idx].toUpperCase()+task.word.slice(task.stress_idx+1);
  if(task.type==='input')return esc(String(task.answer));
  return fmt(task.answer,task);
}
function ruleResult(task){
  const ex=task.explain||task.note||'';
  if(ex)return{html:fmt(ex,task),cls:'rule'};
  if(task.rule&&task.rule!=='исключение')return{html:'Правило: '+fmt(task.rule,task),cls:'rule'};
  return{text:'Исключение — запомните',cls:'rule exception'};
}
function updateProgress(task,ok){
  progress.total++;
  if(ok){progress.correct[task.progressKey]=(progress.correct[task.progressKey]||0)+1;delete progress.wrong[task.progressKey];}
  else{progress.wrong[task.progressKey]=(progress.wrong[task.progressKey]||0)+1;delete progress.correct[task.progressKey];}
  saveProgress();
}

function renderTrainer(){
  const base=getTasks(currentTopic);const isStress=currentTopic.type==='stress';
  const root=$('topicContent');root.innerHTML='';
  if(!base.length){root.innerHTML='<div class="rule-text">Нет заданий.</div>';return;}
  let selectedPos=new Set(),selectedCats=new Set(),infinite=false;
  let pool=[...base],remaining=null,history=[],histIdx=-1;
  let current=null,answered=false,sCorrect=0,sWrong=0,sessionWrong={};
  let answeredIds=new Set();let sessionAnswers={};const keyMap=[];
  const statsEl=document.createElement('div');statsEl.className='trainer-stats';root.appendChild(statsEl);
  let posRow=null,catRow=null;
  if(isStress){
    const posAll=[...new Set(base.map(t=>t.pos))].sort();
    posRow=document.createElement('div');posRow.className='chip-row';
    posRow.innerHTML='<button class="chip active" data-pos="all">Все части речи</button>'+posAll.map(p=>'<button class="chip" data-pos="'+esc(p)+'">'+esc(p)+'</button>').join('');
    root.appendChild(posRow);
    catRow=document.createElement('div');catRow.className='chip-row';
    catRow.innerHTML='<button class="chip active" data-cat="all">Все категории</button><button class="chip" data-cat="rule">С правилом</button><button class="chip" data-cat="exception">Исключения</button>';
    root.appendChild(catRow);
  }
  const countInfo=document.createElement('div');countInfo.className='count-avail';root.appendChild(countInfo);
  const controls=document.createElement('div');controls.className='trainer-controls';
  const infLabel=document.createElement('label');const infCheck=document.createElement('input');infCheck.type='checkbox';
  infLabel.append(infCheck,document.createTextNode('Бесконечный режим'));
  const info=document.createElement('span');info.className='info-i';info.textContent='ⓘ';info.title='Бесконечный режим: правильные задания убираются из пула, ошибочные возвращаются чаще.';
  infLabel.appendChild(info);controls.appendChild(infLabel);
  const resetBtn=document.createElement('button');resetBtn.className='reset-btn';resetBtn.textContent='Сбросить прогресс';
  controls.appendChild(resetBtn);root.appendChild(controls);
  const card=document.createElement('div');card.className='word-area';root.appendChild(card);
  const feedback=document.createElement('div');feedback.className='feedback';root.appendChild(feedback);
  const ruleEl=document.createElement('div');ruleEl.className='rule';root.appendChild(ruleEl);
  const hintBtn=document.createElement('button');hintBtn.className='hint-btn-trainer';hintBtn.textContent='💡 Подсказка';root.appendChild(hintBtn);
  const hintText=document.createElement('div');hintText.className='hint-text-trainer hidden';root.appendChild(hintText);
  const btnRow=document.createElement('div');btnRow.className='trainer-nav';root.appendChild(btnRow);
  const prevBtn=document.createElement('button');prevBtn.className='btn-secondary';prevBtn.textContent='← Назад';btnRow.appendChild(prevBtn);
  const nextBtn=document.createElement('button');nextBtn.className='btn-primary';nextBtn.textContent='Дальше →';btnRow.appendChild(nextBtn);
  function updStats(){const acc=(sCorrect+sWrong)===0?0:Math.round(100*sCorrect/(sCorrect+sWrong));statsEl.innerHTML='<span><span class="ls-ok">✅ '+sCorrect+'</span> · <span class="ls-bad">❌ '+sWrong+'</span> · отвечено '+answeredIds.size+'</span><span>🎯 '+acc+'%</span>';}
  function computePool(){let arr=base;if(isStress){if(selectedPos.size)arr=arr.filter(t=>selectedPos.has(t.pos));if(selectedCats.size===1&&selectedCats.has('exception'))arr=arr.filter(t=>t.rule==='исключение');else if(selectedCats.size===1&&selectedCats.has('rule'))arr=arr.filter(t=>t.rule&&t.rule!=='исключение');}return arr;}
  function updateMultiChips(container,attr,allVal,set){container.querySelectorAll('.chip').forEach(c=>{const v=c.dataset[attr];c.classList.toggle('active',v===allVal?set.size===0:set.has(v));});}
  function pickUnanswered(list,excludeId){
    let cands=list;if(excludeId&&cands.length>1){const f=cands.filter(t=>t.id!==excludeId);if(f.length)cands=f;}
    const unanswered=cands.filter(t=>!answeredIds.has(t.id));const source=unanswered.length?unanswered:cands;
    const wts=source.map(t=>1+(progress.wrong[t.progressKey]||0)*2+(sessionWrong[t.id]||0)*3);const tot=wts.reduce((a,b)=>a+b,0);if(!tot)return source[0];
    let r=Math.random()*tot;for(let i=0;i<source.length;i++){r-=wts[i];if(r<=0)return source[i];}return source[source.length-1];
  }
  function rebuildRemaining(){
    remaining=infinite?new Set(pool.filter(t=>!answeredIds.has(t.id)).map(t=>t.id)):null;
  }
  function resetSession(){
    pool=computePool();countInfo.textContent='Доступно заданий: '+pool.length;
    remaining=infinite?new Set(pool.map(t=>t.id)):null;
    history=[];histIdx=-1;sessionWrong={};sCorrect=0;sWrong=0;answeredIds=new Set();sessionAnswers={};lastShownId=null;
    updStats();nextTrainer();
  }
  function showTask(task,restored){
    answered=false;current=task;lastShownId=task.id;
    feedback.textContent='';feedback.className='feedback';ruleEl.textContent='';ruleEl.className='rule';
    hintText.classList.add('hidden');hintText.textContent='';hintBtn.style.display='block';
    renderTaskCard(card,task,chosen=>answerTask(chosen),keyMap);
    hintBtn.onclick=()=>{const ex=task.explain||task.note||task.rule||currentTopic.rule_text||'';hintText.innerHTML='💡 '+fmt(ex,task);hintText.classList.remove('hidden');hintBtn.style.display='none';};
    prevBtn.disabled=histIdx<=0;nextBtn.textContent='Дальше →';
    if(restored){const saved=sessionAnswers[task.id];if(saved){answered=true;applyTaskResult(card,task,saved.chosen,saved.ok);feedback.innerHTML=saved.ok?'✅ Верно!':'❌ Правильно: '+correctAnswerText(task);feedback.className='feedback '+(saved.ok?'correct':'wrong');const rr=ruleResult(task);if(rr.html){ruleEl.innerHTML=rr.html;ruleEl.className=rr.cls;}else{ruleEl.textContent=rr.text;ruleEl.className=rr.cls;}hintBtn.style.display='none';}}
  }
  function nextTrainer(){
    if(history.length&&histIdx+1<history.length){histIdx++;showTask(history[histIdx],true);return;}
    if(!pool.length){feedback.textContent='Нет заданий в фильтре';return;}
    let task=null;
    if(infinite){if(!remaining)remaining=new Set(pool.map(t=>t.id));const rem=pool.filter(t=>remaining.has(t.id));if(!rem.length){card.innerHTML='<div class="all-done">Все задания пройдены! 🎉</div>';hintBtn.style.display='none';prevBtn.disabled=histIdx<=0;current=null;answered=true;return;}task=pickUnanswered(rem,lastShownId);}
    else task=pickUnanswered(pool,lastShownId);
    history.push(task);histIdx=history.length-1;showTask(task,false);
  }
  function answerTask(chosen){
    if(answered||!current)return;answered=true;
    const task=current;
    let ok=false,msg='';
    if(task.type==='stress')ok=chosen===task.stress_idx;
    else if(task.type==='input'){const r=checkInputAnswer(task,chosen);ok=r.ok;msg=r.msg||'';if(!ok&&r.msg){feedback.innerHTML='❌ '+esc(r.msg);feedback.className='feedback wrong';return;}}
    else ok=chosen===task.answer;
    sessionAnswers[task.id]={chosen,ok};answeredIds.add(task.id);
    if(ok){sCorrect++;if(infinite&&remaining)remaining.delete(task.id);}else{sWrong++;sessionWrong[task.id]=(sessionWrong[task.id]||0)+1;}
    updStats();updateProgress(task,ok);applyTaskResult(card,task,chosen,ok);
    feedback.innerHTML=ok?'✅ Верно!':'❌ Правильно: '+correctAnswerText(task);feedback.className='feedback '+(ok?'correct':'wrong');
    const rr=ruleResult(task);if(rr.html){ruleEl.innerHTML=rr.html;ruleEl.className=rr.cls;}else{ruleEl.textContent=rr.text;ruleEl.className=rr.cls;}
    hintBtn.style.display='none';
    nextBtn.textContent=(infinite&&remaining&&remaining.size===0)?'Завершить':'Дальше →';
  }
  nextBtn.addEventListener('click',nextTrainer);
  prevBtn.addEventListener('click',()=>{if(histIdx>0){histIdx--;showTask(history[histIdx],true);}});
  resetBtn.addEventListener('click',()=>{if(confirm('Сбросить прогресс по всем заданиям?')){progress={correct:{},wrong:{},total:0};saveProgress();resetSession();}});
  infCheck.addEventListener('change',()=>{infinite=infCheck.checked;rebuildRemaining();});
  if(isStress){posRow.addEventListener('click',e=>{const b=e.target.closest('.chip');if(!b)return;const v=b.dataset.pos;if(v==='all')selectedPos.clear();else selectedPos.has(v)?selectedPos.delete(v):selectedPos.add(v);updateMultiChips(posRow,'pos','all',selectedPos);resetSession();});catRow.addEventListener('click',e=>{const b=e.target.closest('.chip');if(!b)return;const v=b.dataset.cat;if(v==='all')selectedCats.clear();else selectedCats.has(v)?selectedCats.delete(v):selectedCats.add(v);updateMultiChips(catRow,'cat','all',selectedCats);resetSession();});}
  keyHandler=e=>{
    const tag=(document.activeElement&&document.activeElement.tagName)||'';
    if(tag==='INPUT'||tag==='TEXTAREA')return;
    if(e.key>='1'&&e.key<='9'){const n=+e.key-1;if(!answered&&n>=0&&n<keyMap.length)answerTask(keyMap[n]);e.preventDefault();return;}
    if(e.key==='Enter'||e.key===' '||e.key==='ArrowRight'){e.preventDefault();nextTrainer();return;}
    if(e.key==='ArrowLeft'){e.preventDefault();if(histIdx>0){histIdx--;showTask(history[histIdx],true);}return;}
  };
  resetSession();
}

function buildCountPicker(total,initial){
  const wrap=document.createElement('div');wrap.style.display='flex';wrap.style.flexDirection='column';wrap.style.gap='6px';
  const label=document.createElement('div');label.className='count-label';const avail=document.createElement('span');avail.className='count-avail';label.innerHTML='<span>Количество заданий</span>';label.appendChild(avail);
  const row=document.createElement('div');row.className='count-input-row';const input=document.createElement('input');input.type='number';input.className='count-input';input.min='1';input.value=String(Math.min(Math.max(1,initial),Math.max(1,total)));
  const suffix=document.createElement('span');suffix.className='count-avail';row.append(input,suffix);
  const chips=document.createElement('div');chips.className='suggest-chips';let curTotal=total;
  function refreshChips(){
    chips.innerHTML='';input.max=String(Math.max(1,curTotal));suffix.textContent='из '+curTotal;avail.textContent='доступно: '+curTotal;
    let cands=curTotal<=2?[]:curTotal<=6?[Math.max(2,Math.ceil(curTotal/2))]:[5,10,15,20,30,50].filter(n=>n<curTotal).slice(0,4);
    const uniq=[...new Set(cands.filter(n=>n>0&&n<curTotal))];
    const setActive=v=>chips.querySelectorAll('.suggest-chip').forEach(c=>c.classList.toggle('active',c.dataset.val===String(v)));
    uniq.forEach(n=>{const b=document.createElement('button');b.type='button';b.className='suggest-chip';b.dataset.val=String(n);b.textContent=String(n);b.onclick=()=>{input.value=String(n);setActive(n);};chips.appendChild(b);});
    const allBtn=document.createElement('button');allBtn.type='button';allBtn.className='suggest-chip all-chip';allBtn.dataset.val=String(curTotal);allBtn.textContent='Все ('+curTotal+')';allBtn.onclick=()=>{input.value=String(curTotal);setActive(curTotal);};chips.appendChild(allBtn);
    input.oninput=()=>{const v=Math.max(1,Math.min(curTotal,parseInt(input.value||'1',10)||1));setActive(v);};
    setActive(Math.min(parseInt(input.value||'1',10)||1,curTotal));
  }
  refreshChips();wrap.append(label,row,chips);
  return{wrap,input,setTotal(n){curTotal=Math.max(1,n);if(+input.value>curTotal)input.value=String(curTotal);refreshChips();}};
}

function runQuestionnaire(container,questions,opts){
  opts=opts||{};const storageKey=opts.storageKey||null;const restoreState=opts.restoreState||null;
  let currentQuestions=restoreState?restoreState.questions:questions;
  let qIndex=restoreState?restoreState.qIndex:0;
  let correctCount=restoreState?restoreState.correctCount:0;
  let wrongCount=restoreState?restoreState.wrongCount:0;
  let wrongQuestions=restoreState?restoreState.wrongQuestions:[];
  let answers=restoreState?(restoreState.answers||[]):[];
  let isAnswered=false;const keyMap=[];
  container.innerHTML='';
  const live=document.createElement('div');live.className='test-live-stats';container.appendChild(live);
  const card=document.createElement('div');card.className='word-area';container.appendChild(card);
  const feedback=document.createElement('div');feedback.className='feedback';container.appendChild(feedback);
  const ruleEl=document.createElement('div');ruleEl.className='rule';container.appendChild(ruleEl);
  const btnRow=document.createElement('div');btnRow.className='trainer-nav';container.appendChild(btnRow);
  const prevBtn=document.createElement('button');prevBtn.className='btn-secondary';prevBtn.textContent='← Назад';btnRow.appendChild(prevBtn);
  const nextBtn=document.createElement('button');nextBtn.className='btn-primary';btnRow.appendChild(nextBtn);
  const resultEl=document.createElement('div');resultEl.className='test-result hidden';container.appendChild(resultEl);
  const actionsEl=document.createElement('div');actionsEl.className='test-result-actions hidden';container.appendChild(actionsEl);
  function saveState(){if(!storageKey)return;try{localStorage.setItem(storageKey,JSON.stringify({questions:currentQuestions,answers,qIndex,correctCount,wrongCount,wrongQuestions}));}catch(e){}}
  function clearState(){if(!storageKey)return;try{localStorage.removeItem(storageKey);}catch(e){}}
  function updateLive(){const tot=currentQuestions.length;const answeredCount=answers.filter(Boolean).length;const acc=(correctCount+wrongCount)===0?0:Math.round(100*correctCount/(correctCount+wrongCount));live.innerHTML='<span>Вопрос '+Math.min(qIndex+1,tot)+' из '+tot+' · отвечено '+answeredCount+'</span><span><span class="ls-ok">✅ '+correctCount+'</span> · <span class="ls-bad">❌ '+wrongCount+'</span> · 🎯 '+acc+'%</span>';}
  function showFeedbackFor(q,chosen,ok){feedback.innerHTML=ok?'✅ Верно!':'❌ Правильно: '+correctAnswerText(q);feedback.className='feedback '+(ok?'correct':'wrong');const rr=ruleResult(q);if(rr.html){ruleEl.innerHTML=rr.html;ruleEl.className=rr.cls;}else{ruleEl.textContent=rr.text;ruleEl.className=rr.cls;}}
  function showQ(idx){qIndex=idx;const q=currentQuestions[idx];const saved=answers[idx];isAnswered=!!saved;feedback.textContent='';feedback.className='feedback';ruleEl.textContent='';ruleEl.className='rule';renderTaskCard(card,q,chosen=>{if(!isAnswered)answer(chosen);},keyMap);prevBtn.disabled=idx===0;nextBtn.disabled=!isAnswered;nextBtn.textContent=isAnswered?(idx+1>=currentQuestions.length?'Показать результат':'Дальше →'):(q.type==='input'?'Ответьте':'Ответьте');if(saved){applyTaskResult(card,q,saved.chosen,saved.ok);showFeedbackFor(q,saved.chosen,saved.ok);}updateLive();}
  function answer(chosen){
    if(isAnswered)return;
    const q=currentQuestions[qIndex];let ok=false;
    if(q.type==='stress')ok=chosen===q.stress_idx;
    else if(q.type==='input'){const r=checkInputAnswer(q,chosen);ok=r.ok;if(!ok&&r.msg){feedback.innerHTML='❌ '+esc(r.msg);feedback.className='feedback wrong';return;}}
    else ok=chosen===q.answer;
    answers[qIndex]={chosen,ok};isAnswered=true;
    if(ok)correctCount++;else{wrongCount++;wrongQuestions.push(q);}
    updateProgress(q,ok);applyTaskResult(card,q,chosen,ok);showFeedbackFor(q,chosen,ok);updateLive();saveState();
    nextBtn.disabled=false;nextBtn.textContent=qIndex+1>=currentQuestions.length?'Показать результат':'Дальше →';
  }
  function nextQ(){if(!isAnswered)return;if(qIndex+1>=currentQuestions.length)finish();else{showQ(qIndex+1);saveState();}}
  function initFresh(qs){currentQuestions=qs;qIndex=0;correctCount=0;wrongCount=0;wrongQuestions=[];answers=[];isAnswered=false;resultEl.classList.add('hidden');actionsEl.classList.add('hidden');actionsEl.innerHTML='';card.style.display='flex';btnRow.style.display='flex';live.style.display='flex';feedback.textContent='';ruleEl.textContent='';showQ(0);saveState();}
  function restoreDisplay(){card.style.display='flex';btnRow.style.display='flex';live.style.display='flex';resultEl.classList.add('hidden');actionsEl.classList.add('hidden');actionsEl.innerHTML='';showQ(qIndex);}
  function finish(){
    card.style.display='none';btnRow.style.display='none';feedback.textContent='';ruleEl.textContent='';
    const tot=currentQuestions.length;const acc=tot?Math.round(100*correctCount/tot):0;
    live.innerHTML='<span>Завершено</span><span><span class="ls-ok">✅ '+correctCount+'</span> · <span class="ls-bad">❌ '+wrongCount+'</span> · 🎯 '+acc+'%</span>';
    resultEl.classList.remove('hidden');
    resultEl.innerHTML='<div>Тест завершён</div><div style="font-size:15px;margin-top:6px;color:var(--muted)">Правильных: '+correctCount+' из '+tot+' ('+acc+'%)</div>';
    if(wrongQuestions.length){
      const list=document.createElement('div');list.className='rule-card';list.style.marginTop='12px';list.style.textAlign='left';
      let html='<div class="rule-title" style="font-size:15px">Разбор ошибок</div>';
      wrongQuestions.forEach(q=>{const txt=q.type==='stress'?q.word:q.prompt;html+='<div class="rule-li"><span class="rule-dot">•</span><span>'+fmt(txt,q)+' — <b>'+correctAnswerText(q)+'</b></span></div>';});
      const topicNames=[...new Set(wrongQuestions.map(q=>q.topicId))].map(tid=>{for(const s of SUBJECTS){const t=s.topics.find(x=>x.id===tid);if(t)return t.name;}return tid;});
      html+='<div class="rule-example" style="margin-top:8px"><span class="rule-box-icon">📌</span><div>Повторить: <b>'+esc(topicNames.join(', '))+'</b></div></div>';
      list.innerHTML=html;resultEl.appendChild(list);
    }
    if(currentTopic&&!isMixTopic(currentTopic))saveTopicVisit(currentTopic.id,correctCount+'/'+currentQuestions.length);
    clearState();
    actionsEl.classList.remove('hidden');actionsEl.innerHTML='';
    const retry=document.createElement('button');retry.className='btn-primary';retry.textContent='Пройти ещё раз';retry.onclick=()=>initFresh([...currentQuestions]);actionsEl.appendChild(retry);
    if(wrongQuestions.length){const wb=document.createElement('button');wb.className='btn-warn';wb.textContent='Прорешать ошибки ('+wrongQuestions.length+')';wb.onclick=()=>initFresh([...wrongQuestions]);actionsEl.appendChild(wb);}
    const backBtn=document.createElement('button');backBtn.className='btn-secondary';
    if(opts.onBackToSetup){backBtn.textContent='Изменить настройки';backBtn.onclick=()=>opts.onBackToSetup();}
    else if(opts.onBackToBuilder){backBtn.textContent='Собрать новый вариант';backBtn.onclick=()=>opts.onBackToBuilder();}
    else{backBtn.textContent='К темам';backBtn.onclick=()=>history.back();}
    actionsEl.appendChild(backBtn);
  }
  nextBtn.addEventListener('click',nextQ);
  prevBtn.addEventListener('click',()=>{if(qIndex>0)showQ(qIndex-1);});
  keyHandler=e=>{
    const tag=(document.activeElement&&document.activeElement.tagName)||'';
    if(tag==='INPUT'||tag==='TEXTAREA')return;
    if(e.key>='1'&&e.key<='9'){const n=+e.key-1;if(!isAnswered&&n>=0&&n<keyMap.length)answer(keyMap[n]);e.preventDefault();return;}
    if(e.key==='Enter'||e.key===' '||e.key==='ArrowRight'){e.preventDefault();if(isAnswered)nextQ();return;}
    if(e.key==='ArrowLeft'){e.preventDefault();if(qIndex>0)showQ(qIndex-1);}
  };
  if(restoreState)restoreDisplay();else initFresh(questions);
}

function renderTest(){
  const tasks=getTasks(currentTopic);const root=$('topicContent');root.innerHTML='';
  if(!tasks.length){root.innerHTML='<div class="rule-text">Для этой темы пока нет заданий.</div>';return;}
  const setup=document.createElement('div');setup.className='test-setup';
  const h3=document.createElement('h3');h3.textContent='Настройка теста';setup.appendChild(h3);
  const srcLabel=document.createElement('label');srcLabel.textContent='Отбор заданий';
  const sourceSel=document.createElement('select');sourceSel.innerHTML='<option value="all">Все задания</option><option value="wrong">Только с ошибками</option><option value="fresh">Только не выученные</option>';
  srcLabel.appendChild(sourceSel);setup.appendChild(srcLabel);
  const getFiltered=()=>{let p=[...tasks];if(sourceSel.value==='wrong')p=p.filter(t=>progress.wrong[t.progressKey]);else if(sourceSel.value==='fresh')p=p.filter(t=>!progress.correct[t.progressKey]);return p;};
  const picker=buildCountPicker(getFiltered().length,Math.min(10,getFiltered().length));setup.appendChild(picker.wrap);
  sourceSel.addEventListener('change',()=>picker.setTotal(getFiltered().length));
  const startBtn=document.createElement('button');startBtn.className='test-start-btn';startBtn.textContent='Начать тест';setup.appendChild(startBtn);
  const runner=document.createElement('div');runner.className='hidden';root.append(setup,runner);
  startBtn.addEventListener('click',()=>{const poolAll=getFiltered();if(!poolAll.length){alert('Нет подходящих заданий.');return;}let count=parseInt(picker.input.value||'1',10)||1;count=Math.max(1,Math.min(poolAll.length,count));const qs=[...poolAll].sort(()=>Math.random()-0.5).slice(0,count);setup.classList.add('hidden');runner.classList.remove('hidden');runQuestionnaire(runner,qs,{onBackToSetup:()=>{runner.classList.add('hidden');runner.innerHTML='';setup.classList.remove('hidden');}});});
}

function renderVariantBuilder(subjectFilter){
  if(subjectFilter!==undefined)variantFilterSubject=subjectFilter||null;
  const builder=$('variantBuilder'),runner=$('variantRunner');
  builder.classList.remove('hidden');builder.innerHTML='';runner.classList.add('hidden');runner.innerHTML='';keyHandler=null;
  const savedRaw=localStorage.getItem(VARIANT_KEY);
  if(savedRaw){try{const sv=JSON.parse(savedRaw);if(sv&&sv.questions&&sv.questions.length){const cont=document.createElement('div');cont.className='test-setup';cont.style.marginBottom='12px';const answeredCount=(sv.answers||[]).filter(Boolean).length;cont.innerHTML='<h3>Есть незавершённый вариант</h3><p style="font-size:13px;color:var(--muted)">Вопрос '+(sv.qIndex+1)+' из '+sv.questions.length+' · отвечено '+answeredCount+'</p>';const go=document.createElement('button');go.className='test-start-btn';go.textContent='Продолжить';go.onclick=()=>{builder.classList.add('hidden');runner.classList.remove('hidden');runQuestionnaire(runner,sv.questions,{storageKey:VARIANT_KEY,restoreState:sv,onBackToBuilder:()=>renderVariantBuilder(variantFilterSubject)});};cont.appendChild(go);const del=document.createElement('button');del.className='btn-secondary';del.style.marginTop='8px';del.textContent='Удалить';del.onclick=()=>{localStorage.removeItem(VARIANT_KEY);renderVariantBuilder(variantFilterSubject);};cont.appendChild(del);builder.appendChild(cont);}}catch(e){}}
  const top=document.createElement('div');top.className='test-setup';top.innerHTML='<h3>Индивидуальный вариант</h3><div class="variant-presets"><button id="presetEge" class="btn-primary">Классический ЕГЭ</button><button id="presetOge" class="btn-secondary">Классический ОГЭ</button><button id="clearVariant" class="btn-secondary">Очистить</button></div>';
  builder.appendChild(top);
  const rows=[];const subjectsToShow=variantFilterSubject?SUBJECTS.filter(s=>s.id===variantFilterSubject):SUBJECTS;
  subjectsToShow.forEach(subj=>{const has=subj.topics.some(topicMatches);if(!has)return;const head=document.createElement('div');head.className='variant-subject';head.textContent=(subj.icon||'📚')+' '+subj.name;builder.appendChild(head);subj.topics.filter(topicMatches).forEach(topic=>{const max=getTasks(topic,subj.id).length;if(!max)return;const m=parseTopicMeta(topic);const row=document.createElement('div');row.className='v-topic';row.innerHTML='<div class="v-info"><b>'+esc(m.name)+'</b><small>'+(m.examTask?'задание '+esc(m.examTask)+' ':'')+esc(topic.exam||'')+' · '+(topic.grade?esc(topic.grade)+' класс · ':'')+'доступно: '+max+'</small></div><div class="stepper"><button class="step-btn">−</button><input class="v-count" type="number" min="0" max="'+max+'" value="0"><button class="step-btn">+</button></div>';const input=row.querySelector('.v-count');const btns=row.querySelectorAll('.step-btn');const minus=btns[0],plus=btns[1];minus.addEventListener('click',()=>{input.value=String(Math.max(0,(parseInt(input.value||'0',10)||0)-1));updateTotal();});plus.addEventListener('click',()=>{input.value=String(Math.min(max,(parseInt(input.value||'0',10)||0)+1));updateTotal();});input.addEventListener('input',()=>{input.value=String(Math.max(0,Math.min(max,parseInt(input.value||'0',10)||0)));updateTotal();});builder.appendChild(row);rows.push({topic,max,input,subjectId:subj.id});});});
  const footer=document.createElement('div');footer.className='variant-footer';footer.innerHTML='<div class="count-label"><span>Выбрано заданий</span><b id="variantTotal">0</b></div>';const startBtn=document.createElement('button');startBtn.className='test-start-btn';startBtn.textContent='Начать вариант';footer.appendChild(startBtn);builder.appendChild(footer);
  function updateTotal(){const t=rows.reduce((a,r)=>a+(parseInt(r.input.value||'0',10)||0),0);$('variantTotal').textContent=String(t);}
  top.querySelector('#presetEge').addEventListener('click',()=>{rows.forEach(r=>{const c=r.topic.exam==='ЕГЭ'?Math.min(r.max,r.topic.type==='stress'?5:3):0;r.input.value=String(c);});updateTotal();});
  top.querySelector('#presetOge').addEventListener('click',()=>{rows.forEach(r=>{const c=r.topic.exam==='ОГЭ'?Math.min(r.max,4):0;r.input.value=String(c);});updateTotal();});
  top.querySelector('#clearVariant').addEventListener('click',()=>{rows.forEach(r=>r.input.value='0');updateTotal();});
  startBtn.addEventListener('click',()=>{const selected=[];rows.forEach(r=>{const c=Math.max(0,Math.min(r.max,parseInt(r.input.value||'0',10)||0));if(c>0){const arr=[...getTasks(r.topic,r.subjectId)].sort(()=>Math.random()-0.5).slice(0,c);selected.push(...arr);}});if(!selected.length){alert('Выберите хотя бы одно задание.');return;}const qs=selected.sort(()=>Math.random()-0.5);localStorage.removeItem(VARIANT_KEY);builder.classList.add('hidden');runner.classList.remove('hidden');runQuestionnaire(runner,qs,{storageKey:VARIANT_KEY,onBackToBuilder:()=>renderVariantBuilder(variantFilterSubject)});});
  updateTotal();
}

/* РЕЖИМ РАЗРАБОТЧИКА */
function renderDevTab(tab){const root=$('devContent');root.innerHTML='';if(tab==='topic')renderDevTopic();else if(tab==='task')renderDevTask();else if(tab==='word')renderDevWord();else if(tab==='list')renderDevList();else if(tab==='io')renderDevIO();}
function subjectOptions(){return SUBJECTS.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.name)+'</option>').join('');}

function renderDevTopic(){
  const root=$('devContent');const form=document.createElement('div');form.className='dev-form';
  form.innerHTML='<label>Предмет<select id="d_subj">'+subjectOptions()+'</select></label><label>Название темы<input id="d_name" type="text" placeholder="Зачёт: Формулы — Оптика"></label><label>Класс<select id="d_grade"><option value="10-11">10–11</option><option value="5-9">5–9</option><option value="1">1</option><option value="2">2</option><option value="3">3</option><option value="4">4</option></select></label><label>Экзамен<select id="d_exam"><option value="ЕГЭ">ЕГЭ</option><option value="ОГЭ">ОГЭ</option><option value="базовый">базовый</option></select></label><label>Тип<select id="d_type"><option value="orthography">orthography (варианты)</option><option value="input">input (ввод ответа)</option><option value="stress">stress (слова из words.json)</option></select></label><label>Текст правила<textarea id="d_rule" placeholder="• v=v_0+at\n• s=v_0t+\\frac{at^2}{2}"></textarea></label>';
  root.appendChild(form);
  const btns=document.createElement('div');btns.className='dev-actions';const save=document.createElement('button');save.className='dev-save';save.textContent='Создать тему';
  save.onclick=()=>{const sid=$('d_subj').value;const subj=SUBJECTS.find(s=>s.id===sid);if(!subj){toast('Предмет не найден');return;}const name=$('d_name').value.trim();if(!name){toast('Введите название темы');return;}const topic={id:uid(sid.slice(0,2)+'_t'),name,grade:$('d_grade').value,exam:$('d_exam').value,type:$('d_type').value,rule_text:$('d_rule').value};if(topic.type==='stress')topic.dataFile='words.json';else topic.tasks=[];subj.topics.push(topic);persistDevData();toast('Тема добавлена');renderDevTab('topic');};
  btns.appendChild(save);root.appendChild(btns);
}

function renderDevTask(){
  const root=$('devContent');const form=document.createElement('div');form.className='dev-form';
  const subjSel=document.createElement('select');subjSel.id='dt_subj';subjSel.innerHTML=subjectOptions();
  const topicSel=document.createElement('select');topicSel.id='dt_topic';
  function fillTopics(){const subj=SUBJECTS.find(s=>s.id===subjSel.value);topicSel.innerHTML=(subj?subj.topics:[]).map(t=>'<option value="'+esc(t.id)+'">'+esc(t.name)+' ('+taskCount(t)+')</option>').join('');}
  subjSel.addEventListener('change',fillTopics);fillTopics();
  const l1=document.createElement('label');l1.append(document.createTextNode('Предмет'),subjSel);const l2=document.createElement('label');l2.append(document.createTextNode('Тема'),topicSel);form.append(l1,l2);
  const promptLabel=document.createElement('label');promptLabel.textContent='Вопрос (prompt)';const promptInput=document.createElement('textarea');promptInput.id='dt_prompt';promptLabel.appendChild(promptInput);form.appendChild(promptLabel);
  const optsTitle=document.createElement('div');optsTitle.textContent='Варианты ответа (2–4) и выбор правильного';optsTitle.style.fontSize='13px';optsTitle.style.color='var(--muted)';form.appendChild(optsTitle);
  const optsBox=document.createElement('div');optsBox.className='dev-opts-row';
  function addOpt(val){const row=document.createElement('div');row.className='dev-opt-row';const radio=document.createElement('input');radio.type='radio';radio.name='dt_answer';const inp=document.createElement('input');inp.type='text';inp.className='dt_opt';inp.value=val||'';inp.placeholder='вариант';const del=document.createElement('button');del.type='button';del.textContent='✕';del.className='step-btn';del.onclick=()=>{if(optsBox.children.length>2)row.remove();};row.append(radio,inp,del);optsBox.appendChild(row);}
  addOpt('');addOpt('');addOpt('');addOpt('');form.appendChild(optsBox);
  const addBtn=document.createElement('button');addBtn.type='button';addBtn.className='btn-secondary';addBtn.textContent='+ вариант';addBtn.onclick=()=>{if(optsBox.children.length<4)addOpt('');};form.appendChild(addBtn);
  const answerLabel=document.createElement('label');answerLabel.textContent='Правильный ответ (для input-темы — число)';const answerInput=document.createElement('input');answerInput.type='text';answerInput.id='dt_input_answer';answerLabel.appendChild(answerInput);form.appendChild(answerLabel);
  const noteLabel=document.createElement('label');noteLabel.textContent='Пометка (note)';const noteInput=document.createElement('input');noteInput.type='text';noteInput.id='dt_note';noteLabel.appendChild(noteInput);form.appendChild(noteLabel);
  const expLabel=document.createElement('label');expLabel.textContent='Объяснение (explain)';const expInput=document.createElement('textarea');expInput.id='dt_explain';expLabel.appendChild(expInput);form.appendChild(expLabel);
  root.appendChild(form);
  const btns=document.createElement('div');btns.className='dev-actions';const save=document.createElement('button');save.className='dev-save';save.textContent='Добавить задание';
  save.onclick=()=>{
    const subj=SUBJECTS.find(s=>s.id===subjSel.value);const topic=subj&&subj.topics.find(t=>t.id===topicSel.value);
    if(!topic){toast('Тема не найдена');return;}
    const prompt=promptInput.value.trim();if(!prompt){toast('Введите вопрос');return;}
    const rows=[...optsBox.querySelectorAll('.dev-opt-row')];const opts=[];let answer=null;
    rows.forEach(r=>{const val=r.querySelector('.dt_opt').value.trim();const rad=r.querySelector('input[type=radio]');if(val){opts.push(val);if(rad.checked)answer=val;}});
    if(topic.type==='input'){
      const ans=answerInput.value.trim();if(!ans){toast('Введите правильный ответ');return;}
      if(!topic.tasks)topic.tasks=[];topic.tasks.push({prompt,answer:ans,accept:[],note:noteInput.value.trim(),explain:expInput.value.trim()});
    }else{
      if(opts.length<2){toast('Нужно минимум 2 варианта');return;}
      if(!answer){toast('Отметьте правильный вариант');return;}
      if(!topic.tasks)topic.tasks=[];topic.tasks.push({prompt,options:opts,answer,note:noteInput.value.trim(),explain:expInput.value.trim()});
    }
    persistDevData();toast('Задание добавлено');promptInput.value='';answerInput.value='';noteInput.value='';expInput.value='';rows.forEach(r=>{r.querySelector('.dt_opt').value='';r.querySelector('input[type=radio]').checked=false;});
  };
  btns.appendChild(save);root.appendChild(btns);
}

function renderDevWord(){
  const root=$('devContent');const form=document.createElement('div');form.className='dev-form';
  const wordLabel=document.createElement('label');wordLabel.textContent='Слово';const wordInput=document.createElement('input');wordInput.type='text';wordInput.id='dw_word';wordInput.placeholder='звонит';wordLabel.appendChild(wordInput);form.appendChild(wordLabel);
  const pickLabel=document.createElement('div');pickLabel.textContent='Кликните по ударной гласной';pickLabel.style.fontSize='13px';pickLabel.style.color='var(--muted)';
  const lettersBox=document.createElement('div');lettersBox.id='dw_letters';let selectedIdx=-1;
  function rebuildLetters(){const w=wordInput.value;lettersBox.innerHTML='';selectedIdx=-1;[...w].forEach((ch,i)=>{const el=document.createElement('span');el.className='dev-word-letter'+(VOWELS.has(ch.toLowerCase())?'':' consonant');el.textContent=ch;if(VOWELS.has(ch.toLowerCase())){el.onclick=()=>{selectedIdx=i;[...lettersBox.children].forEach(c=>c.classList.remove('selected'));el.classList.add('selected');};}lettersBox.appendChild(el);});}
  wordInput.addEventListener('input',rebuildLetters);form.appendChild(pickLabel);form.appendChild(lettersBox);
  const clarifyLabel=document.createElement('label');clarifyLabel.textContent='Уточнение (clarify)';const clarifyInput=document.createElement('input');clarifyInput.type='text';clarifyLabel.appendChild(clarifyInput);form.appendChild(clarifyLabel);
  const posLabel=document.createElement('label');posLabel.textContent='Часть речи';const posSel=document.createElement('select');posSel.innerHTML='<option>Существительное</option><option>Прилагательное</option><option>Глагол</option><option>Причастие</option><option>Деепричастие</option><option>Наречие</option>';posLabel.appendChild(posSel);form.appendChild(posLabel);
  const ruleLabel=document.createElement('label');ruleLabel.textContent='Правило (rule)';const ruleInput=document.createElement('input');ruleInput.type='text';ruleLabel.appendChild(ruleInput);form.appendChild(ruleLabel);
  const expLabel=document.createElement('label');expLabel.textContent='Объяснение (explain)';const expInput=document.createElement('textarea');expLabel.appendChild(expInput);form.appendChild(expLabel);
  root.appendChild(form);
  const btns=document.createElement('div');btns.className='dev-actions';const save=document.createElement('button');save.className='dev-save';save.textContent='Добавить слово';
  save.onclick=()=>{const w=wordInput.value.trim();if(!w){toast('Введите слово');return;}if(selectedIdx<0){toast('Кликните по ударной гласной');return;}if(WORDS.some(x=>x.word===w)){toast('Такое слово уже есть');return;}WORDS.push({word:w,stress_idx:selectedIdx,clarify:clarifyInput.value.trim(),pos:posSel.value,rule:ruleInput.value.trim()||'исключение',explain:expInput.value.trim()});persistDevData();toast('Слово добавлено');wordInput.value='';clarifyInput.value='';ruleInput.value='';expInput.value='';rebuildLetters();};
  btns.appendChild(save);root.appendChild(btns);
}

function renderDevList(){
  const root=$('devContent');
  SUBJECTS.forEach(subj=>{
    const head=document.createElement('div');head.className='variant-subject';head.textContent=(subj.icon||'📚')+' '+subj.name;root.appendChild(head);
    if(!subj.topics.length){const d=document.createElement('div');d.className='dev-hint';d.textContent='Нет тем';root.appendChild(d);}
    subj.topics.forEach(t=>{
      const item=document.createElement('div');item.className='dev-list-item';
      item.innerHTML='<div><b>'+esc(t.name)+'</b><br><small>'+esc(t.exam||'')+' · '+esc(t.grade||'')+' · заданий: '+taskCount(t)+'</small></div>';
      const acts=document.createElement('div');acts.style.display='flex';acts.style.gap='6px';
      const edit=document.createElement('button');edit.className='step-btn';edit.textContent='✎';edit.onclick=()=>editTopicDialog(subj,t);
      const del=document.createElement('button');del.className='step-btn';del.style.color='var(--bad)';del.style.borderColor='var(--bad)';del.textContent='✕';del.onclick=()=>{if(confirm('Удалить тему «'+t.name+'»?')){subj.topics=subj.topics.filter(x=>x.id!==t.id);persistDevData();renderDevTab('list');}};
      acts.append(edit,del);item.appendChild(acts);root.appendChild(item);
    });
  });
}
function editTopicDialog(subj,t){const name=prompt('Название темы:',t.name);if(name===null)return;const oldRule=t.rule_text||'';const rule=prompt('Текст правила:',oldRule);t.name=name.trim()||t.name;if(rule!==null)t.rule_text=rule;persistDevData();renderDevTab('list');toast('Сохранено');}

function renderDevIO(){
  const root=$('devContent');const box=document.createElement('div');box.className='test-setup';
  box.innerHTML='<h3>Экспорт и импорт базы</h3><p style="font-size:13px;color:var(--muted)">Выгружает все локальные правки в JSON. Импорт заменит локальные данные.</p>';
  const exportBtn=document.createElement('button');exportBtn.className='test-start-btn';exportBtn.textContent='Скачать db.json';
  exportBtn.onclick=()=>{const blob=new Blob([JSON.stringify({subjects:SUBJECTS,words:WORDS},null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='db.json';a.click();URL.revokeObjectURL(a.href);};box.appendChild(exportBtn);
  const fileInput=document.createElement('input');fileInput.type='file';fileInput.accept='.json';fileInput.style.marginTop='10px';
  fileInput.onchange=()=>{const file=fileInput.files[0];if(!file)return;const reader=new FileReader();reader.onload=()=>{try{const data=JSON.parse(reader.result);if(!data.subjects)throw new Error('нет поля subjects');SUBJECTS=data.subjects;WORDS=data.words||WORDS;persistDevData();toast('Импортировано');renderHome();}catch(e){toast('Ошибка файла: '+e.message);}};reader.readAsText(file);};box.appendChild(fileInput);
  const resetBtn=document.createElement('button');resetBtn.className='dev-del';resetBtn.style.marginTop='12px';resetBtn.textContent='Сбросить к исходной базе';resetBtn.onclick=()=>{if(confirm('Удалить все локальные правки и вернуть данные из data/*.json?')){resetDevData();toast('Сброшено');renderHome();renderDevTab('topic');}};box.appendChild(resetBtn);
  root.appendChild(box);
}

init();