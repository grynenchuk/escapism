(()=>{
 const api=()=>window.escapismSocial;
 async function showAuthor(id){
  const [author]=await api().publicPeople([id]);
  if(author)socialAuthorPage(author);
 }
 window.escMountAuthorDiscovery=async (box,author,friend=false)=>{
  const actions=box.querySelector('.author-connection-actions');
  if(!actions||author.user_id===api().myId())return;
  const button=document.createElement('button');
  button.type='button';button.className='secondary author-follow';button.textContent='Підписатися';button.disabled=true;
  const block=document.createElement('button');
  block.type='button';block.className='secondary author-block';block.textContent='Заблокувати';block.disabled=true;
  const status=document.createElement('small');status.setAttribute('role','status');
  actions.append(button,block,status);
  if(friend){button.textContent='Підписка через дружбу';button.setAttribute('aria-pressed','true');}
  else try{
   let followed=(await api().followedAuthors()).includes(author.user_id);
   const paint=()=>{button.textContent=followed?'Відписатися':'Підписатися';button.setAttribute('aria-pressed',String(followed));};
   paint();button.disabled=false;
   button.onclick=async()=>{
    button.disabled=true;
    try{await api().setAuthorFollow(author.user_id,!followed);followed=!followed;paint();status.textContent='';void updateAuthorSubscriberCount(box,author.user_id);}
    catch{status.textContent='Не вдалося змінити підписку.';}
    finally{button.disabled=false;}
   };
  }catch{status.textContent='Підписки тимчасово недоступні.';}
  try{
   let blocked=(await api().commentBlocklist()).some(row=>row.blocked_id===author.user_id);
   const paint=()=>{block.textContent=blocked?'Розблокувати':'Заблокувати';block.setAttribute('aria-pressed',String(blocked));};
   paint();block.disabled=false;
   block.onclick=async()=>{
    if(!blocked&&!confirm('Заблокувати коментарі цього автора під твоїми дописами?'))return;
    block.disabled=true;
    try{await api().setCommentBlock(author.user_id,!blocked);blocked=!blocked;paint();status.textContent='Збережено.';}
    catch{status.textContent='Не вдалося змінити блокування.';}
    finally{block.disabled=false;}
   };
  }catch{block.remove();}
 };
 window.escOpenAuthorFriends=(friends)=>{
  const dialog=document.createElement('dialog');
  dialog.className='esc-discovery-dialog';
  dialog.setAttribute('aria-label','Друзі автора');
  dialog.innerHTML='<h3>Друзі автора</h3><div class="actions"><button type="button" class="secondary" aria-pressed="false" data-mutual>Спільні друзі</button><button type="button" class="secondary" data-close>Закрити</button></div><ul></ul><p role="status"></p>';
  const list=dialog.querySelector('ul'),status=dialog.querySelector('p');
  const filter=dialog.querySelector('[data-mutual]');
  const draw=(rows,empty)=>{
   list.replaceChildren();
   status.textContent=rows.length?'':empty;
   for(const friend of rows){
    const item=document.createElement('li'),button=document.createElement('button');
    button.type='button';button.className='secondary';button.textContent=friend.alias||'Автор Escapism';
    button.onclick=()=>{dialog.close();void showAuthor(friend.user_id);};
    item.append(button);list.append(item);
   }
  };
  draw(friends,'Друзів поки немає.');
  filter.onclick=async()=>{
   if(filter.getAttribute('aria-pressed')==='true'){
    filter.setAttribute('aria-pressed','false');draw(friends,'Друзів поки немає.');return;
   }
   filter.disabled=true;
   try{
    const me=api().myId(),links=await api().friends();
    const ids=new Set(links.filter(link=>link.status==='accepted').map(link=>link.requester===me?link.addressee:link.requester));
    filter.setAttribute('aria-pressed','true');draw(friends.filter(friend=>ids.has(friend.user_id)),'Спільних друзів поки немає.');
   }catch{status.textContent='Не вдалося завантажити спільних друзів.';}
   finally{filter.disabled=false;}
  };
  dialog.querySelector('[data-close]').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  document.body.append(dialog);dialog.showModal();
 };
 function installSearch(){
  const header=document.querySelector('body > header nav');
  if(!header)return;
  const trigger=document.createElement('button');
  trigger.type='button';trigger.className='navbtn';trigger.textContent='Пошук';
  trigger.addEventListener('click',openSearch);
  header.prepend(trigger);
 }
 function openSearch(){
  if(!api()?.myId()){window.escapismStart?.();return;}
  const dialog=document.createElement('dialog');
  dialog.className='esc-discovery-dialog';
  dialog.setAttribute('aria-label','Пошук в Escapism');
  dialog.innerHTML='<form><label class="field">Пошук в Escapism<input type="search" required maxlength="120" minlength="2" placeholder="Фраза, автор або тема дуелі"></label><label class="field">Шукати в<select name="kind"><option value="all">Усюди</option><option value="posts">Тексти</option><option value="authors">Автори</option><option value="duels">Дуелі</option></select></label><div class="actions"><button class="primary">Знайти</button><button type="button" class="secondary" data-close>Закрити</button></div></form><div role="status" data-results></div>';
  document.body.append(dialog);dialog.showModal();
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  dialog.querySelector('[data-close]').onclick=()=>dialog.close();
  const form=dialog.querySelector('form'),result=dialog.querySelector('[data-results]');
  let sequence=0;
  form.onsubmit=async event=>{
   event.preventDefault();
   const query=form.querySelector('input').value.trim();
   if(query.length<2)return;
   const request=++sequence;
   result.textContent='Шукаємо…';
   try{
    const found=await api().discoverySearch(query);
    if(request!==sequence||!dialog.open)return;
    const groups=[['posts','Тексти'],['authors','Автори'],['duels','Дуелі']];
    const label=(type,row)=>{
     if(type==='authors')return row.alias||row.name;
     if(type==='duels')return row.topic;
     const body=escFormatPlain(row.body);
     const position=body.toLocaleLowerCase('uk').indexOf(query.toLocaleLowerCase('uk'));
     return body.slice(Math.max(0,position-36),Math.max(0,position-36)+150)||'Відкрити допис';
    };
    result.innerHTML=groups.filter(([type])=>found[type].length&&(form.elements.kind.value==='all'||form.elements.kind.value===type)).map(([type,title])=>`<section><h4>${title}</h4><ul>${found[type].map((row,i)=>`<li><button type="button" class="secondary" data-result="${type}" data-index="${i}">${esc(label(type,row))}</button></li>`).join('')}</ul></section>`).join('')||'Нічого не знайдено.';
    result.querySelectorAll('[data-result]').forEach(button=>button.onclick=async()=>{
     const type=button.dataset.result,row=found[type][Number(button.dataset.index)];
     dialog.close();
     if(type==='authors'){await showAuthor(row.user_id);return;}
     if(type==='posts'){await openNoticeFeedback(row.id,null);return;}
     const archived=row.status==='completed'||Date.parse(row.ends_at)<=Date.now();
     const target=document.querySelector('#community-content');
     if(!target)return;
     await communityDuels(target,false,archived);
     target.querySelector(`[data-duel-id="${CSS.escape(row.id)}"]`)?.scrollIntoView({block:'center'});
    });
   }catch{if(request===sequence)result.textContent='Не вдалося виконати пошук.';}
  };
 }
 window.escCommentOnSelection=async (root,text)=>{
  const id=root.dataset.personPost;
  const area=root.querySelector('.feedback-area');
  if(!id||!area)return;
  area.hidden=false;
  await loadPostFeedback(area,{id});
  const input=area.querySelector('.feedback-input');
  if(!input)return;
  area._commentQuote=text;
  area.querySelector('.comment-quote-draft')?.remove();
  const preview=document.createElement('div');
  preview.className='comment-quote-draft';
  const quote=document.createElement('blockquote');
  quote.textContent=text;
  const remove=document.createElement('button');
  remove.type='button';remove.className='secondary';remove.textContent='Прибрати цитату';
  remove.onclick=()=>{area._commentQuote=null;preview.remove();};
  preview.append(quote,remove);input.closest('.feedback-compose').before(preview);
  input.focus();
 };
 installSearch();
})();
