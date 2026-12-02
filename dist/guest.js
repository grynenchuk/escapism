/* Відкритий перегляд. Дані надходять лише з окремих публічних серверних функцій. */
(function(){
 let current='home',request=0;
 const visiblePosts=new Map();
 const skeleton='<div role="status" aria-label="Завантажуємо стрічку">'+('<div class="guest-skeleton" aria-hidden="true"><i></i><i></i><i></i></div>').repeat(3)+'</div>';
 const names={home:'Головна',feed:'Дописи',events:'Події',contests:'Конкурси',forum:'Форум',chat:'Спільний чат'};
 const icons={home:'home',feed:'feed',events:'events',contests:'contests',forum:'feed',chat:'messages'};
 const eventTypes={slam:'Літературний слем',literary:'Літературний захід',reading:'Читання віршів',workshop:'Майстерня',meeting:'Зустріч',other:'Подія'};
 const types={poetry:'Вірш',prose:'Проза',proposal:'Пропозиція',personal:'Особистий допис',general:'Допис'};
 function safeImage(s){return typeof s==='string'&&/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(s)?s:''}
 function date(s){let d=new Date(s);return Number.isNaN(d.valueOf())?'':d.toLocaleDateString('uk-UA',{day:'numeric',month:'long',year:'numeric'})}
 function nav(){return Object.entries(names).filter(([key])=>key!=='forum'&&key!=='chat').map(([key,name])=>`<button type="button" data-guest-nav="${key}" ${key===current?'aria-current="page"':''}>${communityIcon(icons[key])}<span>${name}</span></button>`).join('')}
 function postDate(s){let d=new Date(s);return Number.isNaN(d.valueOf())?'':d.toLocaleString('uk-UA',{day:'numeric',month:'long',year:'numeric',hour:'2-digit',minute:'2-digit'})}
 function post(p,reading=false){
  const avatar=safeImage(p.author_photo),image=safeImage(p.image),id=esc(p.id);
  if(p.id&&!reading)visiblePosts.set(String(p.id),p);
  const alias=esc(p.author_alias||'Автор');
  const body=reading?escFormatRender(p.body):esc(escFormatPlain(p.body).trim().slice(0,360))+(escFormatPlain(p.body).trim().length>360?'…':'');
  return `<article class="social-post guest-post ${reading?'guest-reader':''}"><div class="social-post-author">${avatar?`<img src="${esc(avatar)}" alt="">`:'<span class="social-avatar">✳</span>'}<div><strong>${alias}</strong><small>${esc(postDate(p.created_at))} · ${esc(types[p.post_type]||'Допис')}</small></div></div>
  <div class="social-post-text">${body}</div>${image?`<img class="social-post-image" src="${esc(image)}" alt="Зображення до допису">`:''}
  <div class="post-actions">${!reading?`<button type="button" class="post-action" data-guest-read="${id}">Читати твір</button>`:''}
  <button type="button" class="post-action" data-guest-action="like" data-post-id="${id}">♥ Подобається · ${Number(p.likes)||0}</button>
  <button type="button" class="post-action" data-guest-action="save" data-post-id="${id}">☆ Зберегти</button></div></article>`;
 }
 function openWork(id,author=null){
  const item=visiblePosts.get(id);
  if(!item)return;
  window.escapismAnalytics?.view('public-work',{repeat:true});
  const back=current;
  request++;
  const box=shell();
  box.innerHTML=`${post(item,true)}${author?`<p><a href="${esc(escShareUrl('author',author.slug||author.id))}">Читати більше творів автора у просторі</a></p>`:''}<button type="button" class="secondary" data-guest-read-done>Дочитано · До стрічки</button>`;
  wire(box);
  box.querySelector('[data-guest-read-done]').onclick=()=>{
   void show(back);
   window.escapismReadingMilestone?.();
  };
  document.querySelector('#app')?.scrollIntoView({block:'start'});
 }
 function event(e){return `<article class="guest-card"><span class="eyebrow">${esc(eventTypes[e.category]||'ПОДІЯ')}</span><h3>${esc(e.title)}</h3><p class="guest-meta">${esc(date(e.starts_at))} ${e.location?' · '+esc(e.location):''}${e.group_name?' · '+esc(e.group_name):''}</p>${e.details?`<p>${esc(e.details)}</p>`:''}</article>`}
 function contest(c){let img=safeImage(c.image);return `<article class="guest-card guest-contest">${img?`<img src="${esc(img)}" alt="Обкладинка конкурсу">`:''}<div><span class="eyebrow">ЛІТЕРАТУРНИЙ КОНКУРС</span><h3>${esc(c.title)}</h3><p class="guest-meta">Організатор: ${esc(c.organizer||'Автор')} · Учасників: ${Number(c.participants)||0} / ${Number(c.capacity)||0}</p>${c.topic?`<p><strong>Тема:</strong> ${esc(c.topic)}</p>`:''}<details><summary>Умови та подробиці</summary><p>${esc(c.conditions||'')}</p><p>Участь: ${Number(c.fee)||0} грн · Призовий фонд: ${Number(c.prize)||0} грн${c.rounds?' · Турів: '+Number(c.rounds):''}${c.venue?' · '+esc(c.venue):''}</p></details><button type="button" class="secondary" data-contest-share="${esc(c.id)}">↗ Поділитися конкурсом</button></div></article>`}
 async function read(name,args){
  if(!window.escapismGuestRead&&document.readyState!=='complete')await new Promise(resolve=>{
   window.addEventListener('escapism-public-api-ready',resolve,{once:true});
   window.addEventListener('load',resolve,{once:true});
  });
  if(!window.escapismGuestRead)throw Error('connection');
  return window.escapismGuestRead(name,args);
 }
 function wire(root){
  root.querySelectorAll('[data-guest-nav]').forEach(b=>b.onclick=()=>{show(b.dataset.guestNav);window.scrollTo({top:0,behavior:'instant'})});
  root.querySelectorAll('[data-guest-action]').forEach(b=>b.onclick=()=>window.escapismGuestAction?.(b.dataset.guestAction,b.dataset.postId));
  root.querySelectorAll('[data-guest-read]').forEach(b=>b.onclick=()=>openWork(b.dataset.guestRead));root.querySelectorAll('[data-contest-share]').forEach(b=>b.onclick=async()=>{let url=new URL('/',location.origin);url.searchParams.set('notification','contests');url.searchParams.set('contest',b.dataset.contestShare);url.searchParams.set('round','1');try{await navigator.clipboard.writeText(url.href);b.textContent='✓ Посилання скопійовано'}catch{prompt('Скопіюй посилання на конкурс:',url.href)}});

 }
 function shell(){document.body.classList.add('guest-browsing');document.body.classList.remove('community-mode','has-character','simulator-active');let screen=document.querySelector('#screen');screen.innerHTML=`<div class="guest-shell"><nav class="guest-nav" aria-label="Розділи для гостей">${nav()}</nav><button type="button" class="secondary guest-site-guide" data-open-site-guide>✦ Путівник</button><main class="guest-content" id="guest-content"></main><nav class="guest-bottom" aria-label="Розділи для гостей">${nav()}</nav></div>`;wire(screen);return screen.querySelector('#guest-content')}
 async function show(tab){current=names[tab]?tab:'home';window.escapismAnalytics?.view(current);let n=++request,box=shell();if(current==='forum'||current==='chat'){box.innerHTML='<button type="button" class="secondary" data-guest-nav="home">До головної</button><section></section>';wire(box);window.escapismDiscussions.mount(box.querySelector('section'),current);return}box.innerHTML=skeleton;try{if(current==='home'){let [posts,events,contests]=await Promise.all([read('esc_guest_posts',{p_offset:0,p_order:'popular'}),read('esc_guest_events'),read('esc_guest_contests')]);if(n!==request||!box.isConnected)return;box.innerHTML=`<div class="eyebrow">ЛАСКАВО ПРОСИМО ДО ESCAPISM</div><h2>Тут починаються нові історії</h2><p class="guest-lead">Читай авторів, відкривай літературні події та знаходь конкурси. Знайомство з простором починається просто зараз.</p><nav class="guest-home-links" aria-label="Спілкування"><button type="button" data-guest-nav="forum"><strong>Форум</strong><span>Теми й дискусії</span></button><button type="button" data-guest-nav="chat"><strong>Спільний чат</strong><span>Розмова наживо</span></button></nav><div class="guest-heading"><div><span class="eyebrow">СЛОВА, ЯКІ ЧИТАЮТЬ</span><h3>Популярні тексти</h3></div></div>${posts.length?posts.slice(0,3).map(post).join(''):'<p class="muted">Тут з’являться перші тексти.</p>'}<div class="guest-home-links"><button data-guest-nav="events"><strong>Події</strong><span>${events.length?esc(events[0].title):'Відкривай літературні події'}</span></button><button data-guest-nav="contests"><strong>Конкурси</strong><span>${contests.length?esc(contests[0].title):'Знаходь нові можливості'}</span></button></div>`}
 else if(current==='feed'){let rows=await read('esc_guest_posts',{p_offset:0,p_order:'newest'});if(n!==request||!box.isConnected)return;box.innerHTML=`<div class="eyebrow">ГОЛОСИ СПІЛЬНОТИ</div><h2>Дописи</h2><div class="guest-feed-actions"><button type="button" class="secondary" data-guest-action="write">Написати твір</button></div><div id="guest-posts">${rows.map(post).join('')||'<p class="muted">Дописів поки немає.</p>'}</div>${rows.length===20?'<button class="secondary guest-more" id="guest-more">Показати ще</button>':''}`;let more=box.querySelector('#guest-more'),offset=rows.length;if(more)more.onclick=async()=>{more.disabled=true;try{let next=await read('esc_guest_posts',{p_offset:offset,p_order:'newest'});if(!box.isConnected||n!==request)return;box.querySelector('#guest-posts').insertAdjacentHTML('beforeend',next.map(post).join(''));offset+=next.length;if(next.length<20)more.remove();else more.disabled=false;wire(box)}catch{if(more.isConnected){more.disabled=false;more.textContent='Не вдалося завантажити · Спробувати ще'}}}}
 else if(current==='events'){let [rows,contests]=await Promise.all([read('esc_guest_events'),read('esc_guest_contests')]);if(n!==request||!box.isConnected)return;box.innerHTML=`<div class="eyebrow">ЗУСТРІНЕМОСЯ НА ПОДІЇ</div><h2>Події</h2><p class="guest-lead">Літературні зустрічі, читання, слеми й конкурси.</p><label class="field">Тип події<select id="guest-event-type"><option value="">Усі події</option><option value="contest">Конкурси</option>${Object.entries(eventTypes).map(([key,name])=>`<option value="${key}">${esc(name)}</option>`).join('')}</select></label><div id="guest-events-results"></div>`;let select=box.querySelector('#guest-event-type'),out=box.querySelector('#guest-events-results');function render(){let kind=select.value,items=kind==='contest'?[]:rows.filter(e=>!kind||e.category===kind),cs=!kind||kind==='contest'?contests:[];out.innerHTML=items.map(event).join('')+cs.map(contest).join('')||'<p class="muted">Подій поки немає.</p>';wire(out)}select.onchange=render;render()}
 else {let rows=await read('esc_guest_contests');if(n!==request||!box.isConnected)return;let requested=new URL(location.href).searchParams.get('contest');if(requested&&/^[0-9a-f-]{36}$/i.test(requested))rows=rows.filter(c=>c.id===requested);box.innerHTML=`<div class="eyebrow">МОЖЛИВОСТІ ДЛЯ АВТОРІВ</div><h2>Конкурси</h2><p class="guest-lead">Знайди тему, яка відгукнеться, та дізнайся умови участі.</p>${rows.map(contest).join('')||'<p class="muted">Конкурс за цим посиланням недоступний або вже завершився.</p>'}`};wire(box)}catch{if(n===request&&box.isConnected)box.innerHTML='<h2>Не вдалося завантажити сторінку</h2><p class="muted">Перевір з’єднання та спробуй ще раз.</p><button type="button" class="secondary" id="guest-retry">Спробувати ще</button>',box.querySelector('#guest-retry').onclick=()=>show(current)}
 }
 window.escapismGuestShare=function(kind,data){window.escapismAnalytics?.view(kind,{repeat:true});let box=shell();if(!data){box.innerHTML='<h2>Сторінку не знайдено</h2><p class="muted">Можливо, її приховано або адресу змінено.</p>';return}let img=safeImage(data.photo),title=data.alias||data.name||'Спільнота',description=kind==='author'?data.story:data.description;box.innerHTML=`<div class="eyebrow">${kind==='author'?'АНКЕТА АВТОРА':'СПІЛЬНОТА'}</div><section class="guest-shared-profile">${img?`<img class="community-avatar" src="${esc(img)}" alt="">`:''}<div><h2>${esc(title)}</h2>${data.city?`<p class="muted">${esc(data.city)}</p>`:''}${description?`<p>${esc(description)}</p>`:''}</div></section>${kind==='community'?`<button type="button" class="secondary" data-guest-action="join-community" data-post-id="${esc(data.id)}">Долучитися до спільноти</button>`:''}`;wire(box);document.querySelector('#app')?.scrollIntoView({behavior:'instant',block:'start'})};
 window.escapismGuestOpenPublicWork=(post,author)=>{
  if(!post?.id)return;
  visiblePosts.set(String(post.id),post);
  current='feed';
  openWork(String(post.id),author);
 };
 window.escapismGuestLiterary=function(kind,item){let box=shell();if(!item){box.innerHTML='<h2>Матеріал не знайдено</h2><p class="muted">Можливо, його ще не опубліковано.</p>';return}let cover=safeImage(item.cover),author=esc(item.author_alias||'Автор'),body=kind==='article'?escFormatRender(item.body||''):(item.chapters||[]).map(c=>`<section><h3>${esc(c.title||'Глава')}</h3><div>${escFormatRender(c.body||'')}</div></section>`).join('');box.innerHTML=`<article class="guest-literary-detail">${cover?`<img src="${esc(cover)}" alt="Обкладинка">`:''}<div class="eyebrow">${kind==='book'?'КНИГА':'СТАТТЯ'}</div><h2>${esc(item.title)}</h2><p class="muted">${author}</p>${item.description||item.excerpt?`<p>${esc(item.description||item.excerpt)}</p>`:''}<div class="guest-literary-body">${body||'<p>Текст поки недоступний.</p>'}</div>${item.reading_url?`<a class="secondary" href="${esc(item.reading_url)}" target="_blank" rel="noopener noreferrer">Читати електронну версію ↗</a>`:''}<p><a href="${esc(escShareUrl('author',item.author_id))}">Більше творів автора у просторі</a></p></article>`;document.querySelector('#app')?.scrollIntoView({block:'start'})};
 window.escapismGuestBrowse=show;document.addEventListener('DOMContentLoaded',()=>{let params=new URL(location.href).searchParams;if(params.has('contest')&&params.get('notification')==='contests')void show('contests')},{once:true});document.querySelector('#guest-continue')?.addEventListener('click',()=>{void show('feed');const opening=request;requestAnimationFrame(()=>{if(request!==opening)return;let content=document.querySelector('#guest-content');if(content)window.scrollTo({top:Math.max(0,window.scrollY+content.getBoundingClientRect().top-12),behavior:'instant'})})});
})();
