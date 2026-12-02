(()=>{
 const cache=new Map(),rendered=new WeakMap();
 let timer=0,loading=false;
 const clean=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const dateRange=value=>{const start=new Date(`${value}T00:00:00Z`),end=new Date(start);end.setUTCDate(end.getUTCDate()+6);const fmt=new Intl.DateTimeFormat('uk-UA',{day:'numeric',month:'long',timeZone:'UTC'});return `${fmt.format(start)} — ${fmt.format(end)}`};
 function badgeMarkup(rows,userId){if(!rows?.length)return '';const latest=rows[0];return `<span class="weekly-author-honors"><button type="button" class="weekly-author-medal" data-weekly-author-user="${clean(userId)}" title="Автор тижня · ${dateRange(latest.week_start)}" aria-label="Автор тижня. Натисни, щоб побачити всі відзнаки."><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2 2.6 5.2L20 8l-3.8 3.8.9 5.5-5.1-2.7-5.1 2.7.9-5.5L4 8l5.4-.8L12 2Z"/><path d="m8 16-1 6 5-2 5 2-1-6"/></svg></button><span class="weekly-author-honors-popover" role="tooltip"><strong>Автор тижня</strong><span class="weekly-author-honors-list">${rows.map(row=>`<span><b>Тиждень ${Number(row.week_number)}</b><time>${clean(dateRange(row.week_start))}</time></span>`).join('')}</span></span></span>`}
 function ensureDialog(){let dialog=document.querySelector('#weekly-author-honors-dialog');if(dialog)return dialog;document.body.insertAdjacentHTML('beforeend',`<dialog class="weekly-author-honors-dialog" id="weekly-author-honors-dialog" aria-labelledby="weekly-author-honors-title"><div class="weekly-author-honors-dialog-head"><h3 id="weekly-author-honors-title">Автор тижня</h3><button type="button" class="weekly-author-honors-dialog-close" aria-label="Закрити">×</button></div><div class="weekly-author-honors-dialog-body"><p class="muted" role="status">Завантажуємо відзнаки…</p></div></dialog>`);dialog=document.querySelector('#weekly-author-honors-dialog');dialog.querySelector('.weekly-author-honors-dialog-close').addEventListener('click',()=>dialog.close());dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close()});return dialog}
 function renderDialog(dialog,rows){const body=dialog.querySelector('.weekly-author-honors-dialog-body');if(!rows?.length){body.innerHTML='<p class="muted">Історії відзнак поки немає.</p>';return}body.innerHTML=`<ul class="weekly-author-honors-dialog-list">${rows.map(row=>`<li><strong>Тиждень ${Number(row.week_number)}</strong><time>${clean(dateRange(row.week_start))}</time></li>`).join('')}</ul>`}
 async function openDialog(userId,button){const dialog=ensureDialog();dialog.querySelector('.weekly-author-honors-dialog-body').innerHTML='<p class="muted" role="status">Завантажуємо відзнаки…</p>';try{dialog.showModal()}catch{return}let rows=cache.get(userId);if(rows){renderDialog(dialog,rows);return}try{const result=await window.escapismSocial.authorWeekBadges([userId]);rows=result.filter(row=>row.user_id===userId).sort((a,b)=>String(b.week_start).localeCompare(String(a.week_start)));cache.set(userId,rows);if(dialog.open&&button.isConnected)renderDialog(dialog,rows)}catch{if(dialog.open)dialog.querySelector('.weekly-author-honors-dialog-body').innerHTML='<p class="error" role="alert">Не вдалося завантажити історію. Спробуй ще раз.</p>'}}
 function decorate(){
  timer=0;const api=window.escapismSocial;if(!api?.myId?.()||!api.authorWeekBadges||loading)return;
  const nodes=[...document.querySelectorAll('[data-badge-user]')],ids=[...new Set(nodes.map(node=>node.dataset.badgeUser).filter(id=>id&&!cache.has(id)))].slice(0,100);
  for(const node of nodes){
   const id=node.dataset.badgeUser,rows=cache.get(id);
   if(!rows||rendered.get(node)===rows)continue;
   rendered.set(node,rows);
   const old=node.nextElementSibling;
   if(old?.classList.contains('weekly-author-honors'))old.remove();
   const html=badgeMarkup(rows,id);
   if(html)node.insertAdjacentHTML('afterend',html);
  }
  if(!ids.length)return;loading=true;api.authorWeekBadges(ids).then(rows=>{for(const id of ids)cache.set(id,[]);for(const row of rows){const list=cache.get(row.user_id)||[];list.push(row);cache.set(row.user_id,list)}for(const list of cache.values())list.sort((a,b)=>String(b.week_start).localeCompare(String(a.week_start)));loading=false;schedule()}).catch(()=>{loading=false;for(const id of ids)cache.set(id,[])})
 }
 function schedule(){if(!timer)timer=setTimeout(decorate,80)}
 document.addEventListener('click',event=>{const button=event.target.closest?.('.weekly-author-medal[data-weekly-author-user]');if(!button)return;event.preventDefault();void openDialog(button.dataset.weeklyAuthorUser,button)});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){cache.clear();schedule()}});
 new MutationObserver(records=>{
  if(records.some(record=>[...record.addedNodes].some(node=>node.nodeType===1&&(node.matches('[data-badge-user]')||node.querySelector('[data-badge-user]')))))schedule();
 }).observe(document.documentElement,{childList:true,subtree:true});schedule();
})();
