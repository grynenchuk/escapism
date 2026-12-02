/* Explicit launch and fixed eight-person single-elimination bracket. */
const knockoutRoundNames=['Чвертьфінали','Півфінали','Фінал'];

function knockoutDraftEligible(c){
 return c.round_format==='knockout'&&c.capacity===8&&c.rounds===3&&c.workflow_stage==='accepting';
}

function renderKnockout(box,c,data,participants,origin,targetRound,participantPanel){
 const api=window.escapismSocial,me=api.myId(),owner=c.owner_id===me;
 const {rounds,matches,hasFund}=data.knockout;
 const name=id=>id?personName(participants.find(p=>p.user_id===id)):'Очікуємо переможця';
 const date=value=>new Intl.DateTimeFormat('uk-UA',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Kyiv'}).format(new Date(value));
 const refresh=()=>openContestDetails(c.id,origin,'activity');
 const slot=box.querySelector('[data-knockout]');
 if(participantPanel)participantPanel.innerHTML='<section class="contest-workflow-card"><h3>Твоя участь</h3><p class="muted">Наразі для тебе немає відкритої форми подання. Стеж за раундами й новинами конкурсу.</p></section>';
 const error=message=>{slot.querySelector('[data-ko-status]').textContent=message};
 if(!rounds.length){
  if(!owner){slot.innerHTML='<p class="notice">Організатор ще не запустив турнір. Подання відкриється після старту.</p>';return;}
  const people=participants.filter(p=>!data.judges.some(j=>j.judge_id===p.user_id));
  const works=data.submissions;
  const peopleIds=new Set(people.map(person=>person.user_id));
  const conflict=work=>work.round_no!==1?'твір належить до іншого раунду':work.publication_group?'твір уже входить до опублікованої групи':!peopleIds.has(work.author_id)?'автора немає серед учасників турніру':'';
  slot.innerHTML=`<h3>Підготовка турніру</h3><p>Учасники · ${people.length} / 8. Реєстрація закриється після запуску.</p>
   ${hasFund?'<p>Призовий фонд залишається зарезервованим до завершення фіналу й окремого підтвердження виплати.</p>':''}
   ${works.length?`<h4>Уже подано · ${works.length}</h4><ul>${works.map(work=>`<li>${esc(work.title)} · ${esc(name(work.author_id))}${conflict(work)?` <strong>· ${esc(conflict(work))}</strong>`:''}</li>`).join('')}</ul>`:''}
   <form data-ko-setup>
    <fieldset><legend>Чвертьфінальні пари</legend><button type="button" class="secondary" data-ko-shuffle>Перемішати випадково</button>
    <div class="knockout-grid">${Array.from({length:4},(_,i)=>`<fieldset><legend>Пара ${i+1}</legend>${[0,1].map(j=>`<label class="field">Учасник ${j+1}<select data-ko-player required><option value="">Обери учасника</option>${people.map(p=>`<option value="${esc(p.user_id)}">${esc(personName(p))}</option>`).join('')}</select></label>`).join('')}</fieldset>`).join('')}</div></fieldset>
    <fieldset><legend>Теми й дедлайни подання</legend><div class="knockout-grid">${knockoutRoundNames.map((label,i)=>`<fieldset><legend>${label}</legend><label class="field">Тема<input required maxlength="250" data-ko-topic value="${esc(c.round_topics?.[i]||(i===0?c.topic:'')||'')}"></label><label class="field">Дедлайн (твій місцевий час)<input type="datetime-local" required data-ko-deadline></label></fieldset>`).join('')}</div></fieldset>
    <div data-ko-preview hidden></div>
    <div class="actions"><button type="button" class="secondary" data-ko-review>Переглянути сітку</button><button type="submit" class="primary" data-ko-start disabled>Розпочати конкурс</button></div>
    <p role="status" data-ko-status></p>
   </form>`;
  const form=slot.querySelector('form'),start=form.querySelector('[data-ko-start]'),preview=form.querySelector('[data-ko-preview]');
  const fields=[...form.querySelectorAll('[data-ko-player]')];
  let confirmed=null;
  function invalidate(){confirmed=null;start.disabled=true;preview.hidden=true;error('');}
  form.addEventListener('input',invalidate);
  form.querySelector('[data-ko-shuffle]').onclick=()=>{
   if(people.length!==8){error('Для жеребкування потрібно рівно 8 учасників.');return;}
   const order=people.map(p=>p.user_id);
   const random=new Uint32Array(1);
   for(let i=order.length-1;i>0;i--){
    const limit=2**32-(2**32%(i+1));
    do{crypto.getRandomValues(random);}while(random[0]>=limit);
    const j=random[0]%(i+1);
    [order[i],order[j]]=[order[j],order[i]];
   }
   fields.forEach((field,i)=>field.value=order[i]);
   invalidate();
  };
  form.querySelector('[data-ko-review]').onclick=()=>{
   const players=fields.map(field=>field.value);
   const topics=[...form.querySelectorAll('[data-ko-topic]')].map(field=>field.value.trim());
   const deadlines=[...form.querySelectorAll('[data-ko-deadline]')].map(field=>Date.parse(field.value));
   if(people.length!==8||players.some(id=>!id)||new Set(players).size!==8){error('Додай рівно 8 учасників і постав кожного в одну пару.');return;}
   if(topics.some(topic=>!topic)||deadlines.some((due,i)=>!Number.isFinite(due)||due<=(deadlines[i-1]??Date.now()))){
    error('Вкажи тему кожного раунду й три майбутні дедлайни в порядку зростання.');return;
   }
   if(works.some(conflict)){
    error('Старт заблоковано. Перевір позначені твори у «Поданих творах» і звір авторів зі списком учасників. Наявні записи збережено.');return;
   }
   confirmed={p_id:c.id,p_players:players,p_topics:topics,p_deadlines:deadlines.map(due=>new Date(due).toISOString()),p_reviewed:works.map(work=>work.id)};
   const pairEntry=id=>{
    const work=works.find(item=>item.author_id===id);
    return `${esc(name(id))} · ${work?`подано «${esc(work.title)}»`:'очікуємо твір'}`;
   };
   preview.innerHTML=`<h4>Сітка перед запуском</h4><ol>${players.filter((_,i)=>i%2===0).map((id,i)=>`<li>${pairEntry(id)} — ${pairEntry(players[i*2+1])}</li>`).join('')}</ol><ol>${topics.map((topic,i)=>`<li>${knockoutRoundNames[i]} · ${esc(topic)} · ${esc(date(deadlines[i]))} (Київ)</li>`).join('')}</ol><p>Переможці пар 1–2 та 3–4 зіграють у двох півфіналах. Їхні переможці зіграють у фіналі.</p>`;
   preview.hidden=false;start.disabled=false;error('');
  };
  form.onsubmit=async event=>{
   event.preventDefault();
   if(!confirmed||start.disabled||!confirm('Розпочати конкурс, відкрити подання віршів і сповістити вісьмох учасників про їхні пари та теми?'))return;
   start.disabled=true;
   try{await api.contestCustomCall('knockout_start_reviewed',confirmed);await refresh();}
   catch(e){
    if(e?.message==='submission review is stale'){invalidate();error('Список поданих творів змінився. Онови конкурс і ще раз переглянь зіставлення.');return;}
    if(e?.message==='unmatched or already grouped submission'){invalidate();error('Не всі твори можна прив’язати до чвертьфінальних пар. Онови конкурс і перевір подання.');return;}
    error('Не вдалося запустити. Перевір, чи всі учасники, теми й дедлайни доступні, та онови конкурс.');start.disabled=false;
   }
  };
  return;
 }

 const findWork=(round,id)=>data.submissions.find(work=>work.round_no===round&&work.author_id===id);
 const publicWork=(round,id)=>data.publicWorks?.find(work=>work.round_no===round&&work.author_id===id&&work.publication_mode==="named");
 const available=m=>c.workflow_stage==='accepting'&&!m.winner_id&&m.left_id&&m.right_id;
 const winner=matches.find(m=>m.round_no===3)?.winner_id;
 const tabLabels=['Чвертьфінал','Півфінал','Фінал'];
 function submissionForm(m,work,locked=false){
  const readonly=locked||work&&work.publication_mode!=='private';
  return `<details class="knockout-entry" ${Number(targetRound)===m.round_no?'open':''}><summary>${work?'Твій твір':'Надіслати твір'}</summary>
   <form data-ko-submit="${m.round_no}" tabindex="-1">
   <label class="field">Назва<input name="title" required maxlength="200" value="${esc(work?.title||'')}" ${readonly?'readonly':''}></label>
   <label class="field">Твір<textarea name="body" required maxlength="20000" ${readonly?'readonly':''}>${esc(work?.body||'')}</textarea></label>
   ${readonly?'':'<button class="primary" type="submit">'+(work?'Зберегти зміни':'Надіслати твір')+'</button>'}
   <p role="status" data-ko-local-status></p></form></details>`;
 }
 function matchCard(m,r,firstRound){
  const closed=Date.parse(r.deadline)<=Date.now(),primary=firstRound===m.round_no;
  const span=2**(m.round_no-firstRound+1),row=1+(m.slot-1)*span;
  return `<div class="knockout-branch" data-branch="${m.slot%2?'upper':'lower'}" style="--match-row:${row};--match-span:${span}"><div class="knockout-match">
   <div class="knockout-match-heading"><strong>Пара ${m.slot}</strong>${tabLabels[m.round_no]?`<small class="knockout-next-stage">${tabLabels[m.round_no]}</small>`:''}</div>
   <ul class="knockout-players">${[m.left_id,m.right_id].map(id=>{
    const own=Boolean(id&&id===me),submitted=id&&findWork(m.round_no,id);
    const visibleWork=owner||own?submitted:publicWork(m.round_no,id);
    const label=name(id)+(own?' · ти':'');
    const clickable=Boolean(id&&participants.some(person=>person.user_id===id));
    return `<li><strong>${clickable?`<button type="button" class="knockout-player-link" data-open-author="${esc(id)}">${esc(label)}</button>`:esc(label)}</strong>
     ${visibleWork?`<small data-ko-work-title>«${esc(visibleWork.title)}»</small>`:id&&(own||owner)?'<small data-ko-work-title>Твір ще не подано</small>':''}
     ${!participantPanel&&own&&primary&&available(m)&&!closed?submissionForm(m,submitted):''}</li>`;
   }).join('')}</ul>
   <small class="knockout-match-status">${m.winner_id?'Переміг: '+esc(name(m.winner_id)):!m.left_id||!m.right_id?'Очікує учасників':closed?'Прийом завершено':'Прийом творів'}</small>
   </div></div>`;
 }
 function roundPanel(r){
  const next=rounds.find(item=>item.round_no===r.round_no+1);
  return `<section role="tabpanel" id="ko-panel-${r.round_no}" aria-labelledby="ko-tab-${r.round_no}" class="knockout-round-card" hidden>
   <header class="knockout-round-header">
    <h4>${tabLabels[r.round_no-1]}</h4>
    <p>${next?`(Наступний раунд — ${tabLabels[r.round_no]})`:'(Завершальний раунд)'}</p>
    <div class="knockout-round-detail"><strong>Тема · ${esc(r.topic||'Тема ще не вказана')}</strong><span>Дедлайн · <time datetime="${esc(r.deadline)}">${esc(date(r.deadline))} (Київ)</time></span></div>
   </header>
   <div class="knockout-bracket-scroll" role="region" aria-label="Матчі раунду" tabindex="0">
    <div class="knockout-bracket" data-next="${Boolean(next)}" style="--bracket-rows:${16/2**r.round_no}">
    ${[r,...(next?[next]:[])].map((phase,index)=>`<section class="knockout-round" data-column="${index+1}">
     ${matches.filter(m=>m.round_no===phase.round_no).map(m=>matchCard(m,phase,r.round_no)).join('')}
    </section>`).join('')}
    </div>
   </div>
  </section>`;
 }
 slot.innerHTML=`<h3 id="knockout-bracket-title">Турнірна сітка</h3>${winner?`<p><strong>Переможець · ${esc(name(winner))}</strong></p>`:''}
 ${winner&&hasFund&&c.workflow_stage!=='completed'?`<p>Фінал визначено. Призовий фонд очікує підтвердження виплати.</p>${owner?'<button type="button" class="primary" data-ko-finish>Завершити конкурс і виплатити приз</button>':''}`:''}
 <div class="knockout-tabs" role="tablist" aria-label="Раунди турніру">${rounds.map(({round_no:id})=>`<button type="button" role="tab" id="ko-tab-${id}" aria-controls="ko-panel-${id}" aria-selected="false" tabindex="-1">${tabLabels[id-1]}</button>`).join('')}</div>
 <p role="status" data-ko-status></p>${rounds.map(r=>roundPanel(r)).join('')}`;
 const tabList=slot.querySelector('[role=tablist]');
 const tabs=[...tabList.querySelectorAll('[role=tab]')];
 function chooseTab(tab){
  for(const item of tabs){
   const selected=item===tab;
   item.setAttribute('aria-selected',String(selected));
   item.tabIndex=selected?0:-1;
   slot.querySelector('#'+item.getAttribute('aria-controls')).hidden=!selected;
  }
 }
 for(const tab of tabs)tab.onclick=()=>chooseTab(tab);
 tabList.onkeydown=event=>{
  const index=tabs.indexOf(event.target);
  if(index<0||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
  event.preventDefault();
  const next=event.key==='Home'?0:event.key==='End'?tabs.length-1:(index+(event.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;
  chooseTab(tabs[next]);tabs[next].focus();
 };
 chooseTab(tabs.find(tab=>tab.id===`ko-tab-${Number(targetRound)}`)||tabs.find(tab=>tab.id===`ko-tab-${matches.find(m=>available(m)&&(m.left_id===me||m.right_id===me))?.round_no}`)||tabs[0]);
 if(participantPanel){
  const ownMatches=matches.filter(m=>m.left_id===me||m.right_id===me);
  if(ownMatches.length)participantPanel.innerHTML=`<section class="contest-workflow-card"><h3>Твоя участь</h3>${ownMatches.map(m=>{
   const round=rounds.find(r=>r.round_no===m.round_no);
   const work=findWork(m.round_no,me);
   const canSubmit=available(m)&&Date.parse(round.deadline)>Date.now();
   return `<article class="knockout-match"><h4>${tabLabels[m.round_no-1]} · Пара ${m.slot}</h4>
    <p data-ko-work-title>${work?`«${esc(work.title)}»`:'Твір ще не подано'}</p>
    ${work||canSubmit?submissionForm(m,work,!canSubmit):'<small>Подання закрито</small>'}</article>`;
  }).join('')}</section>`;
 }
 const formRoot=participantPanel||slot;
 for(const submit of formRoot.querySelectorAll('[data-ko-submit]')){
  const button=submit.querySelector('button[type=submit]');
  if(!button)continue;
  const status=submit.querySelector('[data-ko-local-status]');
  submit.onsubmit=async event=>{
   event.preventDefault();if(button.disabled)return;
   button.disabled=true;
   try{
    await api.contestCustomCall('knockout_submit',{p_id:c.id,p_round:Number(submit.dataset.koSubmit),p_title:submit.elements.title.value,p_body:submit.elements.body.value});
    submit.closest('li,.knockout-match').querySelector('[data-ko-work-title]').textContent=`«${submit.elements.title.value.trim()}»`;
    button.textContent='Зберегти зміни';status.textContent='Твір збережено.';
   }catch{status.textContent='Не вдалося надіслати твір. Перевір дедлайн і статус пари.';}
   finally{button.disabled=false;}
  };
 }
 const targeted=formRoot.querySelector(`[data-ko-submit="${Number(targetRound)}"]`);
 if(targeted){targeted.focus({preventScroll:true});targeted.scrollIntoView({block:'nearest'});}
 const finish=slot.querySelector('[data-ko-finish]');
 if(finish)finish.onclick=async()=>{
  if(finish.disabled||!confirm(`Завершити конкурс і виплатити зарезервовані іскри переможцю: ${name(winner)}?`))return;
  finish.disabled=true;
  try{await api.contestCustomCall('knockout_finish',{p_id:c.id});await refresh();}
  catch{error('Не вдалося завершити конкурс і виплатити приз. Онови конкурс і перевір стан фонду.');finish.disabled=false;}
 };
}
