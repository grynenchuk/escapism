(() => {
 const fonts={lora:'Lora',escapism:'Neucha',plex_mono:'IBM Plex Mono',literata:'Literata',cormorant:'Cormorant Garamond'};
 const fontKey='escapism_preferred_font',intentKey='escapism-guest-action';
 // Public feed IDs paired with the verified public profiles of these works.
 const sheetWorks=[
  ['1d0e1068-3fc1-4fc2-b68f-422ea15ca626','5cbbb5f9-52b7-45fc-997e-7579d2270c60'],
  ['ccb2c939-df67-43c0-aa70-6a898f8a5216','0ae804a6-f266-40cb-99a3-a41a9597c329'],
  ['24eca487-2db8-48d1-93a1-3acca778a204','24dfcc05-ce51-4380-a26f-13bdca7c7811']
 ];
 const root=document.documentElement,sheet=document.querySelector('.landing-sheet');
 function read(store,key){try{return store.getItem(key);}catch{return null;}}
 function write(store,key,value){try{store.setItem(key,value);}catch{}}
 function forget(store,key){try{store.removeItem(key);}catch{}}
 window.escapismApplyPreferredFont=()=>{
  const value=read(localStorage,fontKey);
  if(!Object.hasOwn(fonts,value))return;
  root.dataset.fontStyle=value;
  write(localStorage,'escapism-font-style',value);
 };
 const stats=document.querySelector('[data-landing-stats]');
 if(stats){
  void (async()=>{
   try{
    const response=await fetch('https://ylkwawistcdgfyqksvum.supabase.co/functions/v1/escapism-public-stats',{
     method:'GET',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(8000)
    });
    if(!response.ok)throw Error('Statistics unavailable');
    const {registeredUsers,publishedWorks}=await response.json();
    if(![registeredUsers,publishedWorks].every(value=>Number.isSafeInteger(value)&&value>=0))throw Error('Invalid statistics');
    const number=new Intl.NumberFormat('uk-UA');
    const plural=new Intl.PluralRules('uk-UA');
    stats.querySelector('[data-stats-users]').textContent=number.format(registeredUsers);
    stats.querySelector('[data-stats-works]').textContent=number.format(publishedWorks);
    stats.querySelector('[data-stats-users-label]').textContent={one:'користувач',few:'користувачі',many:'користувачів'}[plural.select(registeredUsers)];
    stats.querySelector('[data-stats-works-label]').textContent={one:'опублікований твір',few:'опубліковані твори',many:'опублікованих творів'}[plural.select(publishedWorks)];
    stats.querySelector('[data-stats-loading]').hidden=true;
    stats.querySelector('[data-stats-content]').hidden=false;
   }catch{stats.hidden=true;}
  })();
 }
 if(sheet){
  const excerpt=sheet.querySelector('[data-sheet-excerpt]'),author=sheet.querySelector('[data-sheet-author]');
  const buttons=[...sheet.querySelectorAll('[data-sheet-font]')];
  let animation;
  function pick(value,remember){
   if(!Object.hasOwn(fonts,value))value='escapism';
   excerpt.style.setProperty('--sheet-font',JSON.stringify(fonts[value]));
   buttons.forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.sheetFont===value)));
   if(!remember)return;
   write(localStorage,fontKey,value);
   animation?.cancel();
   if(!matchMedia('(prefers-reduced-motion: reduce)').matches)animation=excerpt.animate([{opacity:.5},{opacity:1}],{duration:160});
  }
  pick(read(localStorage,fontKey)||root.dataset.fontStyle,false);
  buttons.forEach(button=>button.onclick=()=>pick(button.dataset.sheetFont,true));
  function unavailable(){excerpt.textContent='Публічний уривок поки недоступний.';}
  async function loadExcerpt(){
   if(sheet.closest('[hidden]')||document.body.classList.contains('signed-in'))return;
   try{
    const rows=await window.escapismGuestRead('esc_guest_posts',{p_offset:0,p_order:'popular'});
    const eligible=row=>row?.author_alias?.trim()&&escFormatPlain(row.body).trim().length>=65;
    let post,profile;
    for(const [workId,authorId] of sheetWorks){
     const candidate=rows.find(row=>row.id===workId);
     if(!eligible(candidate))continue;
     const resolved=await window.escapismResolveShare('author',authorId).catch(()=>null);
     if(resolved?.id===authorId&&resolved.alias===candidate.author_alias){
      post=candidate;profile=resolved;break;
     }
    }
    post??=rows.find(eligible);
    if(!post){unavailable();return;}
    const content=escFormatPlain(post.body).trim();
    const chars=Array.from(content);
    const mobile=matchMedia('(max-width: 760px)');
    const preview=chars.length>260?chars.slice(0,260).join('').trimEnd()+'…':content;
    const showText=()=>{excerpt.textContent=mobile.matches?content:preview;};
    mobile.addEventListener('change',showText);
    showText();
    if(profile){
     const link=document.createElement('a');
     link.href=escShareUrl('author',profile.slug||profile.id);
     link.textContent=post.author_alias;
     author.replaceChildren(link);
    }else author.textContent=post.author_alias;
    const readMore=document.createElement('button');
    readMore.type='button';readMore.className='secondary landing-sheet-read';readMore.textContent='Читати повний твір';
    readMore.onclick=()=>window.escapismGuestOpenPublicWork?.(post,profile);
    author.after(readMore);
   }catch{unavailable();}
  }
  if(window.escapismGuestRead)void loadExcerpt();
  else window.addEventListener('escapism-public-api-ready',loadExcerpt,{once:true});
  window.addEventListener('load',()=>{if(!window.escapismGuestRead)unavailable();},{once:true});
 }
 function dialog(id,title,markup){
  const present=document.getElementById(id);
  if(present)return null;
  const el=document.createElement('dialog');
  el.id=id;el.className='esc-gateway-dialog';el.setAttribute('aria-labelledby',id+'-title');
  el.innerHTML=`<h2 id="${id}-title">${title}</h2>${markup}`;
  el.addEventListener('close',()=>el.remove(),{once:true});
  document.body.append(el);el.showModal();return el;
 }
 window.escapismGuestAction=(action,id=null)=>{
  const el=dialog('guest-google','Увійти через Google','<p>Увійди через Google за 2 секунди, щоб зберегти цей текст на свою полицю та не загубити обраний шрифт.</p><div class="esc-gateway-actions"><button type="button" class="primary" data-login>Увійти через Google</button><button type="button" class="secondary" data-dismiss>Повернутися</button></div><p role="status"></p>');
  if(!el)return;
  el.querySelector('[data-dismiss]').onclick=()=>el.close();
  el.querySelector('[data-login]').onclick=async event=>{
   const button=event.currentTarget;button.disabled=true;
   write(sessionStorage,intentKey,JSON.stringify({action,id,at:Date.now()}));
   try{if(!await window.escapismStart?.())throw Error();}catch{
    forget(sessionStorage,intentKey);button.disabled=false;
    el.querySelector('[role=status]').textContent='Не вдалося почати вхід. Спробуй ще раз.';
   }
  };
 };
 function path(route){
  if(route==='write'){communityPage('feed');void socialComposer();return;}
  communityPage(route);
 }
 window.escapismFirstVisit=user=>!read(localStorage,'escapism-tour-done:'+user.id)&&Date.now()-Date.parse(user.created_at)<86400000;
 window.escapismOpenWelcome=(userId)=>{
  const el=dialog('space-welcome','З чого почнемо сьогодні?','<div class="esc-welcome-paths"><button type="button" class="secondary" data-path="home">Хочу читати</button><button type="button" class="secondary" data-path="write">Хочу публікувати</button><button type="button" class="secondary" data-path="allcommunities">Шукаю спільноту / журнал</button></div><p>Вибір можна змінити пізніше в налаштуваннях.</p><button type="button" class="secondary" data-dismiss>Пропустити</button>');
  if(!el)return;
  const done=()=>write(localStorage,'escapism-tour-done:'+userId,'1');
  el.addEventListener('close',done,{once:true});
  el.querySelector('[data-dismiss]').onclick=()=>el.close();
  el.querySelectorAll('[data-path]').forEach(button=>button.onclick=()=>{done();el.close();path(button.dataset.path);});
 };
 function pendingIntent(){
  try{
   const intent=JSON.parse(read(sessionStorage,intentKey)||'null');
   return intent&&Date.now()-intent.at<30*60*1000?intent:null;
  }catch{return null;}
 }
 window.escapismHasCommunityGuestIntent=()=>pendingIntent()?.action==='join-community';
 window.escapismAfterGuestLogin=async user=>{
  const intent=pendingIntent();
  forget(sessionStorage,intentKey);
  if(intent){
   if(intent.action==='join-community'){
    forget(sessionStorage,'esc-share-intent');
    communityPage('allcommunities');
    try{
     const profile=await window.escapismResolveShare('community',intent.id);
     const api=window.escapismSocial;
     if(profile?.id!==intent.id||api.myId()!==user.id)throw Error();
     try{await api.joinLiteraryCommunity(profile.id,true);}catch(error){if(error?.code!=='23505')throw error;}
     if(api.myId()===user.id)await openLiteraryCommunity(profile.id,'allcommunities');
    }catch{
     const notice=document.createElement('p');notice.className='notice';notice.setAttribute('role','status');
     notice.textContent='Не вдалося приєднатися до спільноти. Можеш повторити дію в каталозі.';
     document.querySelector('#community-content')?.prepend(notice);
    }
    return;
   }
   if(intent.action==='write'){path('write');return;}
   if(['like','save'].includes(intent.action)&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(intent.id)){
    const api=window.escapismSocial;
    communityPage(intent.action==='save'?'shelf':'feed');
    try{
     const post=await api.postById(intent.id);
     if(!post?.esc_public_profiles?.is_public||api.myId()!==user.id)throw Error();
     if(intent.action==='save')await api.toggleSave(intent.id,false);
     else await api.toggleLike(intent.id,false);
    }catch(error){
     if(error?.code!=='23505'){
      const output=document.createElement('p');
      output.className='notice';output.setAttribute('role','status');
      output.textContent='Попередню дію не вдалося завершити. Можеш повторити її біля доступного твору.';
      document.querySelector('#community-content')?.prepend(output);return;
     }
    }
    if(intent.action==='save'){communityPage('shelf');window.escapismReadingMilestone?.();}
    else communityPage('feed');
    return;
   }
  }
  if(window.escapismFirstVisit(user))window.escapismOpenWelcome(user.id);
 };
 window.escapismReadingMilestone=()=>{
  if(read(localStorage,'escapism-install-invited')||document.querySelector('.esc-install-invitation')||installedEscapism())return;
  const invite=document.createElement('aside');invite.className='esc-install-invitation';
  invite.innerHTML='<span>Escapism може бути поруч і як додаток.</span><button type="button" class="secondary" data-install>Встановити</button><button type="button" class="secondary" aria-label="Закрити" data-dismiss>×</button>';
  write(localStorage,'escapism-install-invited','1');
  invite.querySelector('[data-dismiss]').onclick=()=>invite.remove();
  invite.querySelector('[data-install]').onclick=()=>{invite.remove();void window.escapismInstallFromLanding?.();};
  document.body.append(invite);
 };
})();
