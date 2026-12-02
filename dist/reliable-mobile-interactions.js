/* Responsive actions: render immediately and reconcile each committed action. */
(()=>{
 const pendingLikes=new Set();
 window.escapismTogglePostLike=async(button,id,kind)=>{
  const api=window.escapismSocial;
  const user=api?.myId();
  if(button.disabled||!user)return;
  const key=`${user}:${kind}:${id}`;
  if(pendingLikes.has(key))return;
  pendingLikes.add(key);
  const previous=button.getAttribute('aria-pressed')==='true';
  const previousCount=Number(button.textContent.match(/(\d+)\s*$/)?.[1]||0);
  const render=(liked,count)=>{
   button.setAttribute('aria-pressed',String(liked));
   button.classList.toggle('selected',liked);
   button.textContent=`♥ Подобається · ${count}`;
  };
  if(button.nextElementSibling?.matches('[data-like-error]'))button.nextElementSibling.remove();
  button.disabled=true;
  button.setAttribute('aria-busy','true');
  button.classList.add('is-syncing');
  render(!previous,Math.max(0,previousCount+(previous?-1:1)));
  try{
   if(kind==='group')await api.groupReact('likes',id,!previous);
   else await api.toggleLike(id,previous);
  }catch{
   render(previous,previousCount);
   if(button.isConnected){
    const status=document.createElement('span');
    status.className='error';
    status.setAttribute('role','status');
    status.textContent='Не вдалося змінити вподобання. Спробуй ще раз.';
    status.dataset.likeError='';
    button.after(status);
   }
  }finally{
   pendingLikes.delete(key);
   button.disabled=false;
   button.removeAttribute('aria-busy');
   button.classList.remove('is-syncing');
  }
 };

 /* A feed duel is a single action even if the device emits duplicate taps. */
 document.addEventListener('click',event=>{
  const button=event.target.closest?.('[data-feed-duel-open]');if(!button)return;
  event.preventDefault();event.stopImmediatePropagation();if(button.dataset.opening==='true')return;
  button.dataset.opening='true';button.disabled=true;button.setAttribute('aria-busy','true');
  const duelId=button.dataset.duelId;if(duelId)window.__escapismDuelFeedTargetId=duelId;
  if(typeof window.communityPage==='function')window.communityPage('allduels');
  if(duelId){let tries=0;const seek=()=>{if(window.__escapismDuelFeedTargetId!==duelId)return;const card=[...document.querySelectorAll('[data-duel-id]')].find(x=>x.dataset.duelId===duelId);if(card){card.scrollIntoView({behavior:'smooth',block:'start'});card.classList.add('duel-feed-target');window.__escapismDuelFeedTargetId=null;return}if(++tries<80)setTimeout(seek,100);else window.__escapismDuelFeedTargetId=null};setTimeout(seek,80)}
 },true);
})();
