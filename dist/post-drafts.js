/* Чернетки прив'язані до автора та пристрою й нікому не публікуються автоматично. */
(function(){
 const dbPromise=new Promise(resolve=>{try{let q=indexedDB.open('esc-post-drafts',1);q.onupgradeneeded=()=>q.result.createObjectStore('drafts');q.onsuccess=()=>resolve(q.result);q.onerror=()=>resolve(null)}catch{resolve(null)}});
 async function get(key){let db=await dbPromise;if(!db)return null;return new Promise(resolve=>{let r=db.transaction('drafts').objectStore('drafts').get(key);r.onsuccess=()=>resolve(r.result||null);r.onerror=()=>resolve(null)})}
 async function put(key,value,requireSuccess=false){let db=await dbPromise;if(!db)return;return new Promise((resolve,reject)=>{let t=db.transaction('drafts','readwrite');value?t.objectStore('drafts').put(value,key):t.objectStore('drafts').delete(key);t.oncomplete=()=>resolve();t.onabort=t.onerror=()=>requireSuccess?reject(t.error):resolve()})}
 window.escDraftClear=async id=>{let user=window.escapismSocial?.myId();if(user){window.dispatchEvent(new CustomEvent('esc-draft-clear',{detail:user+':'+id}));await put(user+':'+id,null,id==='personal')}};
 window.escDraftSetup=async function(id,box,prefix){
  if(id!=='personal')return setupGroup(id,box,prefix);
  const user=window.escapismSocial?.myId();
  if(!user)return false;
  const key=user+':'+id,body=box.querySelector('#'+prefix+'-body')||box.querySelector('#'+prefix+'-text');
  if(!body)return false;
  const type=box.querySelector('#post-type'),genre=box.querySelector('#post-genre'),feedback=box.querySelector('#post-feedback');
  const image=box.querySelector('#'+prefix+'-image'),file=box.querySelector('#'+prefix+'-file');
  const marker=box.querySelector('#post-draft-actions');
  const status=marker.querySelector('[role="status"]'),discard=marker.querySelector('button');
  const publish=box.querySelector('#publish-post'),error=box.querySelector('#post-error');
  let timer,discarding=false,restoring=false,changed=false;
  function cancelAutosave(event){
   if(event.detail!==key)return;
   changed=true;
   clearTimeout(timer);
   if(!body.isConnected)window.removeEventListener('esc-draft-clear',cancelAutosave);
  }
  window.addEventListener('esc-draft-clear',cancelAutosave);
  function saveDraft(){
   if(discarding||restoring)return;
   changed=true;
   clearTimeout(timer);
   const value={text:body.value,type:type?.value,genre:genre?.value,feedback:feedback?.value,image:image?.files?.[0]||null,file:file?.files?.[0]||null};
   timer=setTimeout(()=>void put(key,value),100);
  }
  body.addEventListener('input',saveDraft);
  for(const field of [type,genre,feedback,image,file])field?.addEventListener('change',saveDraft);
  discard.onclick=async()=>{
   if(discarding||publish?.disabled||window.escapismSocial?.myId()!==user)return;
   if(!window.confirm('Очистити чернетку разом із вкладеннями?'))return;
   discarding=true;
   discard.disabled=true;
   if(publish)publish.disabled=true;
   window.dispatchEvent(new CustomEvent('esc-draft-clear',{detail:key}));
   try{
    await put(key,null,true);
    try{sessionStorage.removeItem('escapism-post-attempt:'+user)}catch{}
    escFormatLoad(body,'');
    if(type){type.value='';type.dispatchEvent(new Event('change',{bubbles:true}))}
    if(genre)genre.value='';
    if(feedback)feedback.value='none';
    for(const input of [image,file]){
     if(!input)continue;
     input.value='';input.dispatchEvent(new Event('change',{bubbles:true}));
    }
    if(error)error.textContent='';
    status.textContent='Чернетку очищено.';
   }catch{
    status.textContent='Не вдалося очистити чернетку. Спробуй ще раз.';
   }finally{
    discarding=false;
    discard.disabled=false;
    if(publish)publish.disabled=false;
   }
  };
  const draft=await get(key);
  if(changed||!body.isConnected||!box.contains(body)||window.escapismSocial?.myId()!==user)return false;
  if(!draft)return true;
  restoring=true;
  try{
   if(!body.value)escFormatLoad(body,draft.text||'');
   if(type){
    const savedType=['proposal','personal'].includes(draft.type)?'general':draft.type||'';
    type.value=savedType;
    if(genre&&savedType&&draft.genre){
     genre.innerHTML=window.escLiteraryTaxonomy.genreOptions(savedType,draft.genre);
     genre.disabled=false;
    }
   }
   if(feedback)feedback.value=draft.feedback||'none';
   for(const [input,attachment] of [[image,draft.image],[file,draft.file]]){
    if(!input||!attachment)continue;
    try{
     const transfer=new DataTransfer();
     transfer.items.add(attachment);
     input.files=transfer.files;
     input.dispatchEvent(new Event('change',{bubbles:true}));
    }catch{status.textContent='Чернетку відновлено. Файл потрібно вибрати знову.';}
   }
  }finally{restoring=false;}
  return true;
 };
 async function setupGroup(id,box,prefix){let user=window.escapismSocial?.myId();if(!user)return;let key=user+':'+id,body=box.querySelector('#'+prefix+'-body')||box.querySelector('#'+prefix+'-text');if(!body)return;let type=box.querySelector('#post-type'),genre=box.querySelector('#post-genre'),feedback=box.querySelector('#post-feedback'),image=box.querySelector('#'+prefix+'-image'),file=box.querySelector('#'+prefix+'-file'),draft=await get(key);if(!body.isConnected||!box.contains(body))return;let marker=document.createElement('div');marker.className='draft-notice';marker.innerHTML='<span>Чернетка зберігається на цьому пристрої.</span> <button type="button" class="secondary">Видалити чернетку</button>';let label=body.closest('label'),toolbar=label?.nextElementSibling;((toolbar?.classList.contains('post-format-bar')&&toolbar)||label)?.after(marker);marker.firstElementChild.setAttribute('role','status');let savedImage=draft?.image||null,savedFile=draft?.file||null;if(draft){if(!body.value)escFormatLoad(body,draft.text||'');if(type){let savedType=['proposal','personal'].includes(draft.type)?'general':draft.type||'';type.value=savedType;if(genre&&savedType&&draft.genre){genre.innerHTML=window.escLiteraryTaxonomy.genreOptions(savedType,draft.genre);genre.disabled=false}}if(feedback)feedback.value=draft.feedback||'none';for(let [el,f] of [[image,savedImage],[file,savedFile]])if(el&&f){try{let dt=new DataTransfer();dt.items.add(f);el.files=dt.files;el.dispatchEvent(new Event('change',{bubbles:true}))}catch{marker.firstElementChild.textContent='Текст збережено. Файл потрібно вибрати знову.'}}}
 let timer,discarding=false;window.addEventListener('esc-draft-clear',e=>{if(e.detail===key)clearTimeout(timer)});function saveDraft(){if(discarding)return;clearTimeout(timer);let value={text:body.value,type:type?.value,genre:genre?.value,feedback:feedback?.value,image:savedImage,file:savedFile};timer=setTimeout(()=>put(key,value),100)}body.addEventListener('input',saveDraft);type?.addEventListener('change',saveDraft);genre?.addEventListener('change',saveDraft);feedback?.addEventListener('change',saveDraft);image?.addEventListener('change',()=>{savedImage=image.files?.[0]||null;saveDraft()});file?.addEventListener('change',()=>{savedFile=file.files?.[0]||null;saveDraft()});const discard=marker.querySelector('button');
 discard.onclick=async()=>{clearTimeout(timer);await put(key,null);body.value='';if(type){type.value='';type.dispatchEvent(new Event('change',{bubbles:true}))}if(genre){genre.value=''}if(feedback)feedback.value='none';if(image)image.value='';if(file)file.value='';savedImage=savedFile=null;let preview=box.querySelector('#'+prefix+'-preview'),label=box.querySelector('#'+prefix+'-file-name');if(preview)preview.hidden=true;if(label)label.hidden=true;marker.firstElementChild.textContent='Чернетку видалено.';if(id.startsWith('group:'))openLiteraryCommunity(id.slice(6))};
 };
})();
