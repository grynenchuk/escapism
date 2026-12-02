/* Shared categories for author profiles, post publishing, and personal discovery. */
(function(){
 const directions=[
  {id:'poetry',label:'Поезія',genres:[['lyrical','Лірична'],['philosophical','Філософська'],['civic','Громадянська'],['war','Воєнна'],['nature','Про природу'],['love','Про кохання'],['urban','Міська'],['humor','Гумористична'],['haiku','Хоку'],['free_verse','Вільний вірш'],['other','Інша']]},
  {id:'prose',label:'Проза',genres:[['fantasy','Фентезі'],['science_fiction','Наукова фантастика'],['detective','Детектив'],['romance','Романтика'],['contemporary','Сучасна'],['historical','Історична'],['adventure','Пригодницька'],['horror','Горор'],['psychological','Психологічна'],['other','Інша']]},
  {id:'essay',label:'Есеїстика',genres:[['personal','Особисте есе'],['cultural','Про культуру'],['documentary','Документальна'],['philosophical','Філософська'],['other','Інша']]},
  {id:'criticism',label:'Літературна критика',genres:[['review','Рецензія'],['analysis','Аналіз твору'],['literary_process','Літературний процес'],['other','Інша']]},
  {id:'fanfiction',label:'Фанфіки',genres:[['books','За мотивами книжок'],['film_tv','За мотивами кіно й серіалів'],['games','За мотивами ігор'],['anime','За мотивами аніме'],['other','Інші']]},
  {id:'literary_blog',label:'Книжковий або літературний блог',genres:[['book_blog','Книжкові враження'],['reviews','Огляди й добірки'],['author_diary','Щоденник автора'],['industry','Новини й події'],['other','Інше']]},
  {id:'drama',label:'Драматургія',genres:[['drama','Драма'],['comedy','Комедія'],['tragedy','Трагедія'],['other','Інше']]},
  {id:'translation',label:'Переклад',genres:[['poetry','Поезія'],['prose','Проза'],['classic','Класика'],['other','Інше']]},
  {id:'general',label:'Інше й особисті дописи',genres:[['reflection','Роздуми'],['question','Запитання'],['announcement','Оголошення'],['proposal','Пропозиція'],['personal_note','Особистий запис'],['other','Інше']]}
 ];
 const byId=Object.fromEntries(directions.map(x=>[x.id,x]));
 const esc=s=>typeof window.esc==='function'?window.esc(String(s)):String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function clean(value){return Array.isArray(value)?[...new Set(value.filter(x=>typeof x==='string'))]:[]}
 function choices(prefix,selectedDirections=[],selectedGenres=[]){let dirs=new Set(clean(selectedDirections)),genres=new Set(clean(selectedGenres));return directions.map(d=>{let marked=d.genres.filter(([id])=>genres.has(d.id+':'+id)).length,allMarked=marked===d.genres.length;return `<fieldset class="literary-choice-group ${dirs.has(d.id)||marked?'is-selected':''} ${allMarked?'has-all-genres':''}" data-literary-group="${d.id}"><legend><label><input type="checkbox" data-literary-direction="${d.id}" ${allMarked||dirs.has(d.id)&&!marked?'checked':''}> <span>${esc(d.label)}</span></label></legend><details class="literary-genres-details"><summary>${allMarked?'Усі теми вибрані · уточнити':marked?`${marked} з ${d.genres.length} тем · уточнити`:'Обрати теми'}</summary><div class="literary-genre-list">${d.genres.map(([id,label])=>`<label><input type="checkbox" data-literary-genre="${d.id}:${id}" ${genres.has(d.id+':'+id)||dirs.has(d.id)&&!marked?'checked':''}><span>${esc(label)}</span></label>`).join('')}</div></details></fieldset>`}).join('')}
 function read(root){let genres=[...root.querySelectorAll('[data-literary-genre]:checked')].map(x=>x.dataset.literaryGenre),directions=[...root.querySelectorAll('[data-literary-direction]:checked')].map(x=>x.dataset.literaryDirection);for(let key of genres){let direction=key.split(':')[0];if(!directions.includes(direction))directions.push(direction)}return {directions,genres}}
 function bind(root){
  function updateGroup(group){
   let direction=group?.querySelector('[data-literary-direction]');
   let items=[...group.querySelectorAll('[data-literary-genre]')];
   let checked=items.filter(x=>x.checked).length;
   if(direction)direction.checked=items.length>0&&checked===items.length;
   group?.classList.toggle('is-selected',!!checked);
   group?.classList.toggle('has-all-genres',items.length>0&&checked===items.length);
   let summary=group?.querySelector('.literary-genres-details summary');
   if(summary)summary.textContent=checked===items.length?'Усі теми вибрані · уточнити':checked?`${checked} з ${items.length} тем · уточнити`:'Обрати теми';
  }
  root.querySelectorAll('[data-literary-direction]').forEach(input=>input.addEventListener('change',()=>{
   let group=input.closest('[data-literary-group]');
   group?.querySelectorAll('[data-literary-genre]').forEach(x=>x.checked=input.checked);
   let details=group?.querySelector('.literary-genres-details');
   if(details)details.open=false;
   updateGroup(group);
  }));
  root.querySelectorAll('[data-literary-genre]').forEach(input=>input.addEventListener('change',()=>updateGroup(input.closest('[data-literary-group]'))));
  root.querySelectorAll('[data-literary-group]').forEach(updateGroup);
 }
 function label(direction,genre){let d=byId[direction];if(!d)return null;let g=d.genres.find(x=>x[0]===genre);return {direction:d.label,genre:g?.[1]||null}}
 function genreOptions(direction,selected=''){let d=byId[direction];return `<option value="">Обери жанр або тему</option>${(d?.genres||[]).map(([id,label])=>`<option value="${id}" ${id===selected?'selected':''}>${esc(label)}</option>`).join('')}`}
 window.escLiteraryTaxonomy={directions,choices,read,bind,label,genreOptions,legacyDirection(dirs){let d=clean(dirs);return d.includes('poetry')&&d.includes('prose')?'both':d.includes('prose')?'prose':'poetry'},legacyPostType(direction,genre){return direction==='poetry'?'poetry':direction==='prose'?'prose':direction==='general'&&genre==='proposal'?'proposal':direction==='general'&&genre==='personal_note'?'personal':'general'}};
})();
