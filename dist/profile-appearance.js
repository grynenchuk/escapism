/* Profile appearance shares the existing avatar and profile rendering. */
(() => {
 const defaults={palette:'wine',cover:'none',frame:'none',texture:'plain',cover_path:null,background_path:null};
 const sample={...defaults,palette:'ink',cover:'dusk',frame:'stardust',texture:'stars'};
 const options={
  palette:['Акцент',{wine:'Бордо',forest:'Лісова зелень',ink:'Синє чорнило',plum:'Слива'}],
  cover:['Обкладинка',{none:'Без обкладинки',paper:'Сторінки рукопису',dusk:'Нічна бібліотека',forest:'Лісова тиша',custom:'Власне зображення'}],
  frame:['Рамка аватарки',{none:'Без рамки',manuscript:'Рукопис',stardust:'Зоряний пил',binding:'Книжкова палітурка',quill:'Чорнило й перо'}],
  texture:['Фон профілю',{plain:'Стандартний',paper:'Теплий папір',lines:'Лінії зошита',stars:'Тихе небо',custom:'Власне зображення'}]
 };
 function paint(profile,appearance,coverUrl,backgroundUrl){
  profile.querySelector(':scope > .profile-appearance-cover')?.remove();
  profile.classList.remove('has-custom-profile-background');
  for(const prop of ['background-image','background-size','background-position','background-repeat','background-attachment'])profile.style.removeProperty(prop);
  for(const key of Object.keys(options)){
   const attr='appearance'+key[0].toUpperCase()+key.slice(1);
   if(appearance&&Object.hasOwn(options[key][1],appearance[key]))profile.dataset[attr]=appearance[key];
   else delete profile.dataset[attr];
  }
  if(!appearance)return;
  if(appearance.texture==='custom'&&backgroundUrl){
   profile.classList.add('has-custom-profile-background');
   profile.style.backgroundImage=`linear-gradient(90deg, color-mix(in srgb, var(--surface) 86%, transparent), color-mix(in srgb, var(--surface) 78%, transparent)), url("${backgroundUrl}")`;
   profile.style.backgroundSize='cover';profile.style.backgroundPosition='center';profile.style.backgroundRepeat='no-repeat';profile.style.backgroundAttachment='local';
  }
  if(appearance.cover==='none'||appearance.cover==='custom'&&!coverUrl)return;
  const cover=document.createElement('div');
  cover.className='profile-appearance-cover';
  cover.setAttribute('aria-hidden','true');
  if(appearance.cover==='custom'){
   const image=document.createElement('img');image.src=coverUrl;image.alt='';cover.append(image);
  }
  profile.prepend(cover);
 }
 async function apply(profile,userId){
  if(!profile||!userId)return;
  const api=window.escapismSocial;
  try{
   const settings=await api.profileAppearance(userId);
   if(!profile.isConnected||!settings?.active||!settings.appearance)return;
   const appearance=settings.appearance,expiry=Date.parse(settings.expiresAt);
   let coverUrl,backgroundUrl;
   [coverUrl,backgroundUrl]=await Promise.all([
    appearance.cover_path?api.profileCoverUrl(appearance.cover_path).catch(()=>null):null,
    appearance.background_path?api.profileCoverUrl(appearance.background_path).catch(()=>null):null
   ]);
   if(!profile.isConnected||expiry<=Date.now())return;
   paint(profile,appearance,coverUrl,backgroundUrl);
   function expire(){
    if(!profile.isConnected)return;
    const remaining=expiry-Date.now();
    if(remaining<=0)paint(profile,null);
    else setTimeout(expire,Math.min(remaining,2147483647));
   }
   if(Number.isFinite(expiry))expire();
  }catch{}
 }
 function toJpeg(image){
  const bytes=Uint8Array.from(atob(image.split(',')[1]),letter=>letter.charCodeAt(0));
  return new Blob([bytes],{type:'image/jpeg'});
 }
 async function open(mount){
  const api=window.escapismSocial,user=api?.myId();
  if(!user||mount.querySelector('.profile-appearance-dialog'))return;
  const dialog=document.createElement('dialog');
  dialog.className='profile-appearance-dialog';
  dialog.setAttribute('aria-labelledby','profile-appearance-title');
  dialog.innerHTML=`<div class="appearance-dialog-heading"><div><span class="eyebrow">PREMIUM</span><h3 id="profile-appearance-title">Кастомізувати профіль</h3></div><button type="button" class="secondary" data-appearance-close aria-label="Закрити">×</button></div><p role="status" data-appearance-status>Завантажуємо оформлення…</p><div data-appearance-body></div>`;
  mount.append(dialog);
  const status=dialog.querySelector('[data-appearance-status]');
  dialog.querySelector('[data-appearance-close]').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  dialog.showModal();
  let settings;
  try{settings=await api.profileAppearance(user)}catch{status.textContent='Не вдалося завантажити оформлення. Відкрий цей розділ ще раз.';return}
  if(!dialog.isConnected)return;
  const expiry=Date.parse(settings?.expiresAt);
  let active=settings?.active===true&&Number.isFinite(expiry)&&expiry>Date.now();
  const initial={...defaults,...settings?.appearance};
  let draft=active?{...initial}:{...sample},preparedCover=null,preparedBackground=null,savedCoverUrl=null,savedBackgroundUrl=null,busy=false,generation=0;
  [savedCoverUrl,savedBackgroundUrl]=await Promise.all([
   active&&initial.cover_path?api.profileCoverUrl(initial.cover_path).catch(()=>null):null,
   active&&initial.background_path?api.profileCoverUrl(initial.background_path).catch(()=>null):null
  ]);
  if(!dialog.isConnected)return;
  const body=dialog.querySelector('[data-appearance-body]');
  body.innerHTML=`<div class="appearance-layout"><form data-appearance-form><fieldset ${active?'':'disabled'}><legend>Оформлення</legend>
   ${Object.entries(options).map(([key,[label,values]])=>`<label class="field">${label}<select name="${key}">${Object.entries(values).map(([id,name])=>`<option value="${id}">${name}</option>`).join('')}</select></label>`).join('')}
   <label class="field" data-cover-upload hidden>Зображення обкладинки<input type="file" accept="image/jpeg,image/png,image/webp"><small>JPG, PNG або WebP до 10 МБ.</small></label>
   <label class="field" data-background-upload hidden>Фонове зображення профілю<input type="file" accept="image/jpeg,image/png,image/webp"><small>JPG, PNG або WebP до 10 МБ.</small></label></fieldset>
   <div class="actions" data-appearance-actions ${active?'':'hidden'}><button type="submit" class="primary">Зберегти зміни</button><button type="button" class="secondary" data-appearance-reset>Скинути оформлення</button></div>
   <div data-appearance-locked ${active?'hidden':''}><p>Редагування та збереження доступні з активним Premium.</p><button type="button" class="primary" data-appearance-shop>До магазину</button></div>
   </form><div><h4>Попередній перегляд</h4><div class="appearance-preview"><div class="profile-avatar-column"></div><div class="profile-identity"><h4></h4><p class="muted">Творча анкета</p><span class="appearance-preview-accent">Escapism</span></div></div></div></div>`;
  const form=body.querySelector('form'),fields=form.querySelector('fieldset'),preview=body.querySelector('.appearance-preview');
  const coverFile=form.querySelector('[data-cover-upload] input'),backgroundFile=form.querySelector('[data-background-upload] input'),save=form.querySelector('[type=submit]');
  const avatar=mount.querySelector('#author-preview');
  if(avatar&&!avatar.hidden&&avatar.getAttribute('src')){
   const copy=avatar.cloneNode(false);copy.removeAttribute('id');copy.className='community-avatar';preview.querySelector('.profile-avatar-column').append(copy);
  }else{const fallback=document.createElement('span');fallback.className='community-avatar appearance-avatar-placeholder';fallback.textContent='✳';preview.querySelector('.profile-avatar-column').append(fallback)}
  preview.querySelector('.profile-identity h4').textContent=mount.querySelector('#author-alias')?.value||mount.querySelector('#author-name')?.value||'Твоя анкета';
  function draw(){
   for(const key of Object.keys(options))form.elements[key].value=draft[key];
   form.querySelector('[data-cover-upload]').hidden=draft.cover!=='custom';
   form.querySelector('[data-background-upload]').hidden=draft.texture!=='custom';
   save.disabled=!active||busy||draft.cover==='custom'&&!preparedCover&&!draft.cover_path||draft.texture==='custom'&&!preparedBackground&&!draft.background_path;
   paint(preview,draft,preparedCover||(draft.cover_path===initial.cover_path?savedCoverUrl:null),preparedBackground||(draft.background_path===initial.background_path?savedBackgroundUrl:null));
  }
  form.querySelectorAll('select').forEach(select=>select.onchange=()=>{draft[select.name]=select.value;status.textContent='';draw()});
  form.querySelector('[data-appearance-shop]').onclick=()=>{dialog.close();communityPage('shop')};
  function lock(){
   active=false;generation++;preparedCover=null;preparedBackground=null;coverFile.value='';backgroundFile.value='';draft={...sample};fields.disabled=true;
   form.querySelector('[data-appearance-actions]').hidden=true;form.querySelector('[data-appearance-locked]').hidden=false;status.textContent='Для збереження потрібен активний Premium.';draw();
  }
  if(!active){status.textContent='';draw();return}
  let expiryTimer;
  function checkExpiry(){if(!dialog.isConnected||!active)return;const remaining=expiry-Date.now();if(remaining<=0)lock();else expiryTimer=setTimeout(checkExpiry,Math.min(remaining,2147483647))}
  dialog.addEventListener('close',()=>clearTimeout(expiryTimer),{once:true});checkExpiry();
  async function prepareFile(input,kind){
   const selected=input.files?.[0];if(!selected)return;
   const revision=++generation;busy=true;status.textContent=kind==='cover'?'Готуємо обкладинку…':'Готуємо фонове зображення…';draw();
   try{
    const image=await prepareLiteraryImage(selected,1200);
    if(revision===generation&&dialog.isConnected){if(kind==='cover'){preparedCover=image;draft.cover='custom'}else{preparedBackground=image;draft.texture='custom'}status.textContent=''}
   }catch{if(revision===generation)status.textContent='Обери коректне JPG, PNG або WebP до 10 МБ. Занадто деталізоване зображення спробуй зменшити.'}
   finally{if(revision===generation){busy=false;draw()}}
  }
  coverFile.onchange=()=>void prepareFile(coverFile,'cover');
  backgroundFile.onchange=()=>void prepareFile(backgroundFile,'background');
  form.querySelector('[data-appearance-reset]').onclick=()=>{
   if(fields.disabled)return;generation++;busy=false;preparedCover=null;preparedBackground=null;coverFile.value='';backgroundFile.value='';draft={...defaults};
   status.textContent='Стандартний вигляд у прев’ю. Натисни «Зберегти зміни», щоб застосувати.';draw();
  };
  form.onsubmit=async event=>{
   event.preventDefault();if(save.disabled||api.myId()!==user)return;if(Date.now()>=expiry){lock();return}
   busy=true;fields.disabled=true;draw();status.textContent='Зберігаємо…';
   const uploaded=[];
   try{
    if(draft.cover==='custom'&&preparedCover)uploaded.push(await api.uploadProfileCover(toJpeg(preparedCover)));
    if(draft.texture==='custom'&&preparedBackground)uploaded.push(await api.uploadProfileCover(toJpeg(preparedBackground)));
    if(api.myId()!==user||!active)throw Error('Session changed');
    const cover_path=draft.cover==='custom'?(uploaded[0]||draft.cover_path):null;
    const background_path=draft.texture==='custom'?(uploaded[draft.cover==='custom'&&preparedCover?1:0]||draft.background_path):null;
    const old=await api.saveProfileAppearance({...draft,cover_path,background_path});
    for(const path of [old?.cover_path,old?.background_path].filter(Boolean))void api.removeProfileCover(path).catch(()=>{});
    if(!dialog.isConnected)return;dialog.close();const notice=mount.querySelector('[data-appearance-result]');if(notice)notice.textContent='Оформлення збережено.';
   }catch(error){
    for(const path of uploaded)void api.removeProfileCover(path).catch(()=>{});
    if(error?.code==='42501'||!active)lock();else status.textContent='Не вдалося зберегти оформлення. Спробуй ще раз.';
   }finally{busy=false;fields.disabled=!active;draw()}
  };
  status.textContent='';draw();
 }
 window.escProfileAppearance={apply,open};
})();
