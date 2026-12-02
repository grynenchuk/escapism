/* Shared forum and chat, backed by the existing Escapism session and database. */
(() => {
 const sections=new WeakMap();
 const api=()=>window.escapismDiscussionsApi;
 const categories={general:'Загальне',writing:'Письмо',reading:'Читання',feedback:'Відгуки',ideas:'Ідеї для Escapism'};
 const options=Object.entries(categories).map(([id,label])=>`<option value="${id}">${label}</option>`).join('');
 const timestamp=new Intl.DateTimeFormat('uk-UA',{dateStyle:'short',timeStyle:'short'});
 const chatTime=row=>`<time datetime="${esc(row.created_at)}">${esc(timestamp.format(new Date(row.created_at)))}</time>`;
 const authorPrompt=label=>`<button type="button" class="secondary" data-discussion-signin>${label}</button>`;
 const quote=(row,chat=false)=>row?`${row.author_label}: ${(chat?escRetroPreview(row.body):row.body).replace(/\s+/g,' ').slice(0,115)}`:'Повідомлення поза завантаженим списком';
 const empty=label=>`<p class="community-empty">${label}</p>`;

 function setStatus(root,message,error=false){
  const status=root.querySelector('[data-discussion-status]');
  if(!status)return;
  status.textContent=message;
  status.classList.toggle('error',error);
 }

 function wireSignIn(root){
  root.querySelectorAll('[data-discussion-signin]').forEach(button=>button.onclick=()=>window.escapismStart?.());
 }

 function forum(root){
  root.classList.add('shared-forum');
  root.innerHTML=`<div class="home-heading"><h3>Форум</h3><div class="discussion-forum-header-actions"><button type="button" class="secondary" data-topic-back hidden>← До всіх тем</button>${api().signedIn()?'<button type="button" class="secondary" data-topic-new>Нова тема</button>':authorPrompt('Увійти, щоб написати')}</div></div>
   <form class="discussion-form" data-topic-form hidden>
    <label class="field">Назва теми<input name="title" required minlength="3" maxlength="120"></label>
    <label class="field">Категорія<select name="category">${options}</select></label>
    <label class="field">Текст теми<textarea name="body" rows="4" required maxlength="6000"></textarea></label>
    <button type="submit" class="primary">Опублікувати тему</button>
   </form>
   <div class="discussion-toolbar" data-topic-filters>
    <div class="discussion-sort" role="group" aria-label="Сортування"><button type="button" data-topic-sort="new" aria-pressed="true">Нові</button><button type="button" data-topic-sort="popular" aria-pressed="false">Популярні</button></div>
    </div><div class="discussion-categories" data-topic-categories role="group" aria-label="Категорії форуму">${[['','Усі категорії'],...Object.entries(categories)].map(([id,label])=>`<button type="button" data-category="${id}" aria-pressed="${!id}">${label}</button>`).join('')}
   </div><p class="muted discussion-status" data-discussion-status role="status"></p><div data-topic-content></div>`;
  const out=root.querySelector('[data-topic-content]');
  const filters=root.querySelector('[data-topic-filters]');
  const form=root.querySelector('[data-topic-form]');
  const categoryBar=root.querySelector('[data-topic-categories]');
  let category='';
  function selectCategory(value){
   category=value;
   categoryBar.querySelectorAll('[data-category]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.category===value)));
  }
  const back=root.querySelector('[data-topic-back]');
  let sort='new';
  let topics=[],current=null,request=0,pendingVote=false;

  const scoreButtons=(row,isReply=false)=>`<div class="discussion-vote" role="group" aria-label="${isReply?'Голосування за відповідь':'Голосування за тему'}">
   <button type="button" class="secondary" data-vote="1" aria-label="Голос за" aria-pressed="${Number(row.my_vote)===1}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 13 7-7 7 7m-7-7v13"/></svg></button>
   <span aria-label="Рейтинг">${Number(row.score)||0}</span>
   <button type="button" class="secondary" data-vote="-1" aria-label="Голос проти" aria-pressed="${Number(row.my_vote)===-1}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 11 7 7 7-7m-7 7V5"/></svg></button>
  </div>`;
  const forumMeta=(row,showCategory=false)=>`<div class="discussion-meta">
   ${showCategory&&row.author?`<button type="button" class="discussion-author discussion-profile" data-open-author="${esc(row.author_id)}">${connectionAvatar(row.author)}<span>${esc(row.author.alias||row.author_label)}</span><span class="profile-spark-badge" data-badge-user="${esc(row.author_id)}"></span></button>`:row.author_id?`<button type="button" class="discussion-author" ${api().signedIn()?`data-open-author="${esc(row.author_id)}"`:'data-discussion-signin'}>${esc(row.author_label)}</button>`:`<strong>${esc(row.author_label)}</strong>`}
   <span class="discussion-forum-details"><time datetime="${esc(row.created_at)}">${esc(timestamp.format(new Date(row.created_at)))}</time>
   ${showCategory?`<span class="discussion-category">${esc(categories[row.category]||categories.general)}</span>`:''}</span>
  </div>`;
  const wireVote=(card,row,isReply=false)=>card.querySelectorAll('[data-vote]').forEach(button=>button.onclick=async()=>{
   if(!api().signedIn()){window.escapismStart?.();return;}
   if(pendingVote)return;
   pendingVote=true;
   const previous=Number(row.my_vote)||0;
   const selected=Number(button.dataset.vote);
   const value=selected===previous?0:selected;
   try{
    await (isReply?api().replyVote:api().vote)(row.id,value);
    row.my_vote=value;
    row.score=(Number(row.score)||0)+value-previous;
    if(isReply||current===row){
     const old=card.querySelector('.discussion-vote');
     old.outerHTML=scoreButtons(row,isReply);
     wireVote(card,row,isReply);
     card.querySelector(`[data-vote="${selected}"]`)?.focus({preventScroll:true});
    }else if(!current){await load();}
   }catch{setStatus(root,'Не вдалося зберегти голос. Спробуй ще раз.',true);}
   finally{pendingVote=false;}
  });

  function drawList(hasMore){
   filters.hidden=categoryBar.hidden=false;
   out.innerHTML=topics.length?topics.map(row=>`<article class="social-post discussion-card">
    <h4><button type="button" class="discussion-title" data-topic-open>${esc(row.title)}</button></h4>
    ${forumMeta(row,true)}
    <p class="discussion-body">${esc(row.body.length>220?row.body.slice(0,220)+'…':row.body)}</p>
    <div class="discussion-actions">${scoreButtons(row)}<button type="button" class="secondary" data-topic-open>Відповіді · ${Number(row.replies)||0}</button></div>
   </article>`).join(''):empty('У цій категорії ще немає тем.');
   out.querySelectorAll('.discussion-card').forEach((card,i)=>{
    const row=topics[i];
    wireVote(card,row);
    card.querySelectorAll('[data-topic-open]').forEach(button=>button.onclick=()=>open(row));
   });
   wireSignIn(out);
   if(hasMore){
    const more=document.createElement('button');
    more.className='secondary';
    more.textContent='Показати ще теми';
    more.onclick=()=>{more.disabled=true;void load(true);};
    out.append(more);
   }
  }

  async function load(append=false){
   current=null;
   back.hidden=true;filters.hidden=categoryBar.hidden=false;
   const token=++request,offset=append?topics.length:0;
   setStatus(root,'Завантажуємо теми…');
   try{
    const rows=await api().topics(sort,category,offset);
    if(token!==request||!root.isConnected)return;
    topics=append?[...topics,...rows]:rows;
    drawList(rows.length===25);
    setStatus(root,'');
   }catch{
    if(token!==request)return;
    out.innerHTML='<button type="button" class="secondary">Спробувати ще раз</button>';
    out.firstElementChild.onclick=()=>void load();
    setStatus(root,'Не вдалося завантажити теми.',true);
   }
  }

  function open(row){
   ++request;
   current=row;
   filters.hidden=categoryBar.hidden=true;
   form.hidden=true;
   setStatus(root,'');
   back.hidden=false;
   out.innerHTML=`<article class="social-post discussion-card"><h4 tabindex="-1">${esc(row.title)}</h4>${forumMeta(row,true)}
     <p class="discussion-body">${esc(row.body)}</p><div class="discussion-actions">${scoreButtons(row)}<button type="button" class="secondary" data-topic-reply>Відповісти</button></div></article>
    <h4>Відповіді</h4><div data-forum-replies></div><button type="button" class="secondary" data-more-replies hidden>Ще відповіді</button>
    ${api().signedIn()?'<form class="discussion-form" data-reply-form><div class="discussion-reply-preview" data-reply-preview hidden><span></span><button type="button" class="secondary" aria-label="Скасувати відповідь">×</button></div><label class="field">Твоя відповідь<textarea name="body" rows="3" maxlength="3000" required></textarea></label><button type="submit" class="primary">Надіслати відповідь</button></form>':authorPrompt('Увійти, щоб відповісти')}`;
   out.querySelector('h4').focus({preventScroll:true});
   wireVote(out.querySelector('.discussion-card'),row);
   wireSignIn(out);
   const list=out.querySelector('[data-forum-replies]');
   const more=out.querySelector('[data-more-replies]');
   const replyForm=out.querySelector('[data-reply-form]');
   const preview=replyForm?.querySelector('[data-reply-preview]');
   out.querySelector('[data-topic-reply]').onclick=()=>{
    if(replyForm){selectReply(null);replyForm.elements.body.focus();}
    else window.escapismStart?.();
   };
   let replies=[],parent=null,offset=0;
   function selectReply(item){
    parent=item;
    preview.hidden=!item;
    preview.querySelector('span').textContent=item?'Відповідь на '+quote(item):'';
    if(item)replyForm.elements.body.focus();
   }
   function drawReplies(){
    const byId=new Map(replies.map(item=>[item.id,item]));
    list.innerHTML=replies.length?replies.map((item,i)=>`<article class="discussion-entry${item.parent_id?' discussion-entry-nested':''}">
      ${forumMeta(item)}${item.parent_id?`<blockquote>${esc(quote(byId.get(item.parent_id)))}</blockquote>`:''}
      <p class="discussion-body">${esc(item.body)}</p>${commentOwnerControls(item,'forum',3000)}
      <div class="discussion-actions">${scoreButtons(item,true)}<button type="button" class="secondary" data-forum-reply="${i}">Відповісти</button></div></article>`).join(''):empty('Відповідей поки немає.');
    bindCommentOwnerControls(list,replies,(item,body)=>{
     item.body=body??'Коментар видалено';
     if(body===null)item.deleted_at=new Date().toISOString();
     drawReplies();
    });
    wireSignIn(list);
    list.querySelectorAll('.discussion-entry').forEach((entry,i)=>wireVote(entry,replies[i],true));
    list.querySelectorAll('[data-forum-reply]').forEach(button=>button.onclick=()=>{
     if(replyForm)selectReply(replies[Number(button.dataset.forumReply)]);
     else window.escapismStart?.();
    });
   }
   async function loadReplies(){
    more.disabled=true;
    list.setAttribute('aria-busy','true');
    try{
     const page=await api().replies(row.id,offset);
     const merged=new Map(replies.map(item=>[item.id,item]));
     page.forEach(item=>merged.set(item.id,item));
     replies=[...merged.values()].sort((a,b)=>a.created_at.localeCompare(b.created_at)||a.id.localeCompare(b.id));
     offset+=page.length;
     drawReplies();
     more.hidden=page.length<100;
    }catch{setStatus(root,'Не вдалося завантажити відповіді.',true);more.hidden=false;}
    finally{more.disabled=false;list.removeAttribute('aria-busy');}
   }
   more.onclick=()=>void loadReplies();
   void loadReplies();
   if(replyForm){
    preview.querySelector('button').onclick=()=>selectReply(null);
    replyForm.onsubmit=async event=>{
     event.preventDefault();
     const body=replyForm.elements.body.value.trim();
     if(!body){setStatus(root,'Напиши текст відповіді.',true);return;}
     const button=replyForm.querySelector('[type="submit"]');
     if(button.disabled)return;
     button.disabled=true;
     try{
      const item=await api().reply(row.id,parent?.id??null,body);
      if(!replies.some(existing=>existing.id===item.id))replies.push(item);
      drawReplies();
      replyForm.reset();
      selectReply(null);
      setStatus(root,'Відповідь опубліковано.');
     }catch{setStatus(root,'Не вдалося надіслати відповідь. Спробуй ще раз.',true);}
     finally{button.disabled=false;}
    };
   }
  }

  const create=root.querySelector('[data-topic-new]');
  if(create)create.onclick=()=>{form.hidden=!form.hidden;if(!form.hidden)form.elements.title.focus();};
  form.onsubmit=async event=>{
   event.preventDefault();
   const title=form.elements.title.value.trim(),body=form.elements.body.value.trim();
   if(title.length<3||!body){setStatus(root,'Введи назву від 3 символів і текст теми.',true);return;}
   const button=form.querySelector('[type="submit"]');
   if(button.disabled)return;
   button.disabled=true;
   try{
    const row=await api().newTopic(title,body,form.elements.category.value);
    form.reset();
    selectCategory('');
    open({...row,score:0,my_vote:0,replies:0});
    setStatus(root,'Тему опубліковано.');
   }catch{setStatus(root,'Не вдалося створити тему. Спробуй ще раз.',true);}
   finally{button.disabled=false;}
  };
  categoryBar.querySelectorAll('[data-category]').forEach(button=>button.onclick=()=>{
   if(category===button.dataset.category)return;
   selectCategory(button.dataset.category);
   void load();
  });
  back.onclick=async()=>{await load();out.querySelector('[data-topic-open]')?.focus({preventScroll:true});};
  const sortButtons=filters.querySelectorAll('[data-topic-sort]');
  sortButtons.forEach(button=>button.onclick=()=>{
   if(sort===button.dataset.topicSort)return;
   sort=button.dataset.topicSort;
   sortButtons.forEach(control=>control.setAttribute('aria-pressed',String(control===button)));
   void load();
  });
  wireSignIn(root);
  void load();
  return ()=>{};
 }

 function chat(root){
  root.innerHTML=`<div class="home-heading"><h3>Спільний чат</h3></div>
   <div class="shared-chat-log" aria-label="Останні повідомлення" tabindex="0"></div>
   <p class="muted discussion-status" data-discussion-status role="status"></p>
   <dialog class="chat-reaction-dialog" aria-labelledby="chat-reaction-title">
    <div class="chat-reaction-heading"><h4 id="chat-reaction-title">Вподобайки</h4><button type="button" class="secondary" data-reactions-close aria-label="Закрити">×</button></div>
    <p data-reactions-status role="status"></p><ul data-reactions-list></ul>
    <button type="button" class="secondary" data-reactions-more hidden>Показати ще</button>
   </dialog>
   ${api().signedIn()?`<form class="discussion-form" data-chat-form>
    <div class="discussion-reply-preview" data-reply-preview hidden><span></span><button type="button" class="secondary" aria-label="Скасувати відповідь">×</button></div>
    <label class="shared-chat-color-setting">Колір моїх повідомлень <select data-chat-color aria-label="Колір моїх повідомлень"><option value="burgundy">Бордо</option><option value="olive">Олива</option><option value="blue">Синій</option><option value="violet">Фіолетовий</option><option value="amber">Бурштин</option></select></label>
    <div class="shared-chat-compose">
     <div class="message-editor" data-chat-editor role="textbox" aria-label="Повідомлення" aria-multiline="true" contenteditable="true" data-placeholder="Напиши повідомлення…"></div>
     <button type="submit" class="primary">Надіслати</button>
    </div>
   </form>`:authorPrompt('Увійти, щоб написати в чат')}`;
  const log=root.querySelector('.shared-chat-log');
  const form=root.querySelector('[data-chat-form]');
  const preview=form?.querySelector('[data-reply-preview]');
  const input=form?.querySelector('[data-chat-editor]');
  const chatColor=form?.querySelector('[data-chat-color]');
  if(chatColor){try{const saved=localStorage.getItem('escapism_shared_chat_color');if(['burgundy','olive','blue','violet','amber'].includes(saved))chatColor.value=saved}catch{}chatColor.onchange=()=>{try{localStorage.setItem('escapism_shared_chat_color',chatColor.value)}catch{}}}
  const dialog=root.querySelector('.chat-reaction-dialog');
  const reactionList=dialog.querySelector('[data-reactions-list]');
  const reactionStatus=dialog.querySelector('[data-reactions-status]');
  const reactionMore=dialog.querySelector('[data-reactions-more]');
  let reactionRequest=0,reactionId=null,reactionOffset=0;
  async function loadReactionProfiles(){
   const request=++reactionRequest;
   reactionMore.hidden=true;
   reactionStatus.textContent='Завантажуємо…';
   try{
    const people=await api().chatReactionProfiles(reactionId,reactionOffset);
    if(request!==reactionRequest||!dialog.open)return;
    reactionList.insertAdjacentHTML('beforeend',people.map(person=>`<li>${connectionAvatar(person)}<span>${esc(person.alias)}</span></li>`).join(''));
    reactionOffset+=people.length;
    reactionStatus.textContent=reactionOffset?'':'Поки без вподобайок';
    reactionMore.textContent='Показати ще';
    reactionMore.hidden=people.length<30;
   }catch{
    if(request!==reactionRequest||!dialog.open)return;
    reactionStatus.textContent='Не вдалося завантажити вподобайки.';
    reactionMore.textContent='Спробувати ще раз';
    reactionMore.hidden=false;
   }
  }
  function openReactions(id){
   if(!form){window.escapismStart?.();return;}
   if(dialog.open)return;
   reactionId=id;reactionOffset=0;backdropDown=false;reactionList.replaceChildren();
   dialog.showModal();
   void loadReactionProfiles();
  }
  reactionMore.onclick=()=>void loadReactionProfiles();
  dialog.querySelector('[data-reactions-close]').onclick=()=>dialog.close();
  function onBackdrop(event){
   if(event.target!==dialog)return false;
   const bounds=dialog.getBoundingClientRect();
   return event.clientX<bounds.left||event.clientX>bounds.right||event.clientY<bounds.top||event.clientY>bounds.bottom;
  }
  let backdropDown=false;
  dialog.addEventListener('pointerdown',event=>{backdropDown=onBackdrop(event);});
  dialog.addEventListener('click',event=>{if(backdropDown&&onBackdrop(event))dialog.close();});
  dialog.addEventListener('close',()=>{
   ++reactionRequest;
   if(reactionId)log.querySelector(`[data-chat-entry="${CSS.escape(reactionId)}"] [data-chat-reactions]`)?.focus({preventScroll:true});
  });
  const pendingLikes=new Set();
  let messages=[],reply=null,busy=false,refreshAgain=false,revision=0,unsubscribe=null,live=false,initialized=false;
  const active=()=>root.isConnected&&!root.hidden&&!document.hidden;
  function selectReply(row){
   reply=row;
   preview.hidden=!row;
   preview.querySelector('span').textContent=row?'Відповідь на '+quote(row,true):'';
   if(row)input.focus();
  }
  function draw(rows,forceBottom=false){
   const previous=log.scrollTop;
   const atBottom=!initialized||log.scrollHeight-log.clientHeight-previous<45;
   messages=rows;
   const byId=new Map(rows.map(row=>[row.id,row]));
   log.innerHTML=rows.length?rows.map((row,i)=>`<article class="discussion-entry ${row.author_id&&row.author_id===window.escapismSocial?.myId()?'is-mine':''}" data-message-color="${esc(row.message_color||'burgundy')}" data-chat-entry="${esc(row.id)}" tabindex="-1">
    <div class="discussion-chat-author">${connectionAvatar(row)}<div class="discussion-chat-identity">
     ${form&&row.author_id?`<button type="button" class="discussion-chat-name author-name-link" data-open-author="${esc(row.author_id)}">${esc(row.author_label)}</button><span class="profile-spark-badge discussion-chat-badges" data-badge-user="${esc(row.author_id)}"></span>`:`<strong class="discussion-chat-name">${esc(row.author_label)}</strong>`}
    </div></div><div class="discussion-chat-bubble">${chatTime(row)}${row.edited_at?'<small class="discussion-chat-edited">змінено</small>':''}${row.reply_to?`<blockquote>${byId.has(row.reply_to)?`<button type="button" class="discussion-quote" data-quote="${esc(row.reply_to)}">${esc(quote(row.quoted||byId.get(row.reply_to),true))}</button>`:esc(quote(row.quoted,true))}</blockquote>`:''}
    <p class="discussion-body">${escRetroRender(row.body)}</p><div class="discussion-actions discussion-chat-actions">
     <button type="button" class="secondary" data-chat-reply="${i}">Відповісти</button>
     ${form&&row.author_id===window.escapismSocial?.myId()?`<details class="chat-message-menu"><summary aria-label="Дії з повідомленням" title="Дії з повідомленням">⋯</summary><div><button type="button" data-chat-edit="${i}">Редагувати</button><button type="button" data-chat-delete="${i}">Видалити</button></div></details>`:''}
     <span class="discussion-chat-like-group"><button type="button" class="discussion-chat-like" data-chat-like="${i}" aria-label="Вподобати повідомлення" aria-pressed="${Boolean(row.my_vote)}" ${pendingLikes.has(row.id)?'disabled':''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5 4.1 12.8a4.7 4.7 0 0 1 6.7-6.6L12 7.4l1.2-1.2a4.7 4.7 0 0 1 6.7 6.6Z"/></svg></button><button type="button" class="discussion-chat-like" data-chat-reactions="${i}" aria-label="Хто вподобав: ${Number(row.score)||0}" aria-haspopup="dialog" ${Number(row.score)>0?'':'hidden'}>${Number(row.score)||0}</button></span></div>
   </div></article>`).join(''):empty('Тут ще тихо. Напиши перше повідомлення.');
   log.querySelectorAll('[data-chat-reactions]').forEach(button=>button.onclick=()=>{
    openReactions(messages[Number(button.dataset.chatReactions)].id);
   });
   log.querySelectorAll('[data-chat-edit]').forEach(button=>button.onclick=()=>{
    const row=messages[Number(button.dataset.chatEdit)],entry=button.closest('[data-chat-entry]'),bubble=entry.querySelector('.discussion-chat-bubble');
    if(!row||!bubble)return;
    bubble.querySelector('.discussion-body')?.remove();
    bubble.querySelector('.chat-message-menu')?.remove();
    const editor=document.createElement('form');editor.className='chat-inline-editor';editor.innerHTML=`<textarea maxlength="1500" aria-label="Редагувати повідомлення"></textarea><div><button type="submit" class="primary">Зберегти</button><button type="button" class="secondary" data-chat-edit-cancel>Скасувати</button></div>`;
    const textarea=editor.querySelector('textarea');textarea.value=row.body;bubble.append(editor);textarea.focus();textarea.setSelectionRange(textarea.value.length,textarea.value.length);
    editor.querySelector('[data-chat-edit-cancel]').onclick=()=>draw(messages);
    editor.onsubmit=async event=>{event.preventDefault();const body=textarea.value.trim(),save=editor.querySelector('[type=submit]');if(!body){setStatus(root,'Повідомлення не може бути порожнім.',true);return}save.disabled=true;try{const updated=await api().editMessage(row.id,body);messages=messages.map(item=>item.id===row.id?{...item,...updated}:item);++revision;draw(messages);setStatus(root,'Повідомлення змінено.')}catch{setStatus(root,'Не вдалося змінити повідомлення.',true);save.disabled=false}};
   });
   log.querySelectorAll('[data-chat-delete]').forEach(button=>button.onclick=async()=>{
    const row=messages[Number(button.dataset.chatDelete)];if(!row||!confirm('Видалити це повідомлення?'))return;
    button.disabled=true;try{await api().deleteMessage(row.id);messages=messages.filter(item=>item.id!==row.id);++revision;draw(messages);setStatus(root,'Повідомлення видалено.')}catch{setStatus(root,'Не вдалося видалити повідомлення.',true);button.disabled=false}
   });
   log.querySelectorAll('[data-chat-like]').forEach(button=>{
    const id=messages[Number(button.dataset.chatLike)].id;
    let hold,startX,startY,longPress=false;
    const cancelHold=event=>{if(event.pointerType==='touch')clearTimeout(hold);};
    button.onpointerdown=event=>{
     longPress=false;
     if(event.pointerType!=='touch'||!event.isPrimary)return;
     startX=event.clientX;startY=event.clientY;
     hold=setTimeout(()=>{
      longPress=true;
      if(button.isConnected)openReactions(id);
     },500);
    };
    button.onpointermove=event=>{
     if(Math.hypot(event.clientX-startX,event.clientY-startY)>10)cancelHold(event);
    };
    button.onpointerup=button.onpointercancel=button.onpointerleave=cancelHold;
    button.oncontextmenu=event=>{if(event.pointerType==='touch'||longPress)event.preventDefault();};
    button.onclick=async event=>{
     if(longPress&&event.detail!==0)return;

     if(!form){window.escapismStart?.();return;}
     const row=messages[Number(button.dataset.chatLike)];
     if(pendingLikes.has(row.id))return;
     const previous=Number(row.my_vote)||0,value=previous?0:1;
     const previousScore=Number(row.score)||0;
     function update(vote,score){
      messages=messages.map(item=>item.id===row.id?{...item,my_vote:vote,score}:item);
      const target=log.querySelector(`[data-chat-entry="${CSS.escape(row.id)}"] [data-chat-like]`);
      if(!target)return;
      target.disabled=pendingLikes.has(row.id);
      if(target.disabled)target.setAttribute('aria-busy','true');
      else target.removeAttribute('aria-busy');
      target.setAttribute('aria-pressed',String(Boolean(vote)));
      const counter=target.nextElementSibling;
      counter.textContent=score;
      counter.hidden=score<=0;
      counter.setAttribute('aria-label',`Хто вподобав: ${score}`);
     }
     pendingLikes.add(row.id);
     ++revision;
     const nextScore=Math.max(0,previousScore+value-previous);
     update(value,nextScore);
     let saved=false;
     try{await api().chatLike(row.id,value);saved=true;}
     catch{setStatus(root,'Не вдалося зберегти вподобайку.',true);}
     finally{
      pendingLikes.delete(row.id);
      ++revision;
      update(saved?value:previous,saved?nextScore:previousScore);
      if(!pendingLikes.size&&refreshAgain&&!busy){refreshAgain=false;void refresh();}
     }
    };
   });
   log.querySelectorAll('[data-chat-reply]').forEach(button=>button.onclick=()=>{
    if(form)selectReply(messages[Number(button.dataset.chatReply)]);
    else window.escapismStart?.();
   });
   log.querySelectorAll('[data-quote]').forEach(button=>button.onclick=()=>{
    const target=log.querySelector(`[data-chat-entry="${CSS.escape(button.dataset.quote)}"]`);
    if(target){target.focus({preventScroll:true});target.scrollIntoView({block:'nearest'});}
   });
   initialized=true;
   log.scrollTop=forceBottom||atBottom?log.scrollHeight:previous;
   try{sessionStorage.setItem('escapism-shared-chat-cache-v1',JSON.stringify({savedAt:Date.now(),rows:messages}))}catch{}
  }
  const chronological=rows=>rows.sort((a,b)=>a.created_at.localeCompare(b.created_at)||a.id.localeCompare(b.id)).slice(-50);
  async function refresh(){
   if(busy||pendingLikes.size){refreshAgain=true;return;}
   busy=true;
   const started=revision;
   try{
    const rows=chronological(await api().messages());
    if(!root.isConnected||root.hidden)return;
    if(started!==revision){refreshAgain=true;return;}
    if(!initialized||JSON.stringify(rows)!==JSON.stringify(messages))draw(rows);
    if(root.querySelector('[data-discussion-status]').dataset.loading){
     delete root.querySelector('[data-discussion-status]').dataset.loading;
     setStatus(root,'');
    }
   }catch(error){
    console.error('Escapism chat load',error.code||error.message);
    if(!initialized)setStatus(root,'Не вдалося завантажити чат. Оновимо автоматично.',true);
   }finally{
    busy=false;
    if(refreshAgain&&!pendingLikes.size&&root.isConnected&&!root.hidden){refreshAgain=false;void refresh();}
   }
  }
  let timer=null,observer=null,ticks=0,refreshTimer=null;
  function stop(){
   if(dialog.open)dialog.close();
   clearInterval(timer);
   clearTimeout(refreshTimer);
   refreshTimer=null;
   timer=null;
   observer?.disconnect();
   observer=null;
   unsubscribe?.();
   unsubscribe=null;
   live=false;
   refreshAgain=false;
  }
  function start(){
   if(timer!==null||!root.isConnected||root.hidden)return;
   observer=new MutationObserver(()=>{if(!root.isConnected||root.hidden)stop();});
   observer.observe(root,{attributes:true,attributeFilter:['hidden']});
   observer.observe(document.body,{childList:true,subtree:true});
   timer=setInterval(()=>{
    if(active()&&(!live||++ticks%5===0))void refresh();
   },12000);
   let subscribedOnce=false;
   unsubscribe=api().subscribe(()=>{
    if(!active()||refreshTimer!==null)return;
    refreshTimer=setTimeout(()=>{
     refreshTimer=null;
     if(active())void refresh();
    },250);
   },status=>{
    const wasLive=live;
    live=status==='SUBSCRIBED';
    if(live&&subscribedOnce&&!wasLive&&active())void refresh();
    if(live)subscribedOnce=true;
   });
   void refresh();
  }

  try{const cached=JSON.parse(sessionStorage.getItem('escapism-shared-chat-cache-v1')||'null');if(cached&&Date.now()-Number(cached.savedAt)<21600000&&Array.isArray(cached.rows)){draw(chronological(cached.rows));setStatus(root,'')}}catch{}
  wireSignIn(root);
  if(form){
   preview.querySelector('button').onclick=()=>selectReply(null);
   input.addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing){event.preventDefault();form.requestSubmit()}});
   form.onsubmit=async event=>{
    event.preventDefault();
    const body=escMessageText(input).trim();
    if(!body){setStatus(root,'Напиши повідомлення.',true);return;}
    if(body.length>1500){setStatus(root,'Повідомлення має містити до 1500 символів.',true);return;}
    const button=form.querySelector('[type="submit"]');
    if(button.disabled)return;
    button.disabled=true;
    input.contentEditable='false';
    try{
     const target=reply;
     const row={...await api().message(body,target?.id??null,chatColor?.value||'burgundy'),quoted:target};
     ++revision;
     draw(chronological([...messages.filter(item=>item.id!==row.id),row]),true);
     input.replaceChildren();
     selectReply(null);
     delete root.querySelector('[data-discussion-status]').dataset.loading;
     setStatus(root,'Повідомлення надіслано.');
    }catch{setStatus(root,'Не вдалося надіслати повідомлення. Спробуй ще раз.',true);}
    finally{button.disabled=false;input.contentEditable='true';}
   };
  }
  if(!initialized){root.querySelector('[data-discussion-status]').dataset.loading='true';setStatus(root,'Завантажуємо повідомлення…')}else{delete root.querySelector('[data-discussion-status]').dataset.loading;setStatus(root,'')}
  return start;
 }

 window.escapismDiscussions={
  mount(root,kind){
   root.classList.add('shared-discussion');
   if(!api()){
    root.innerHTML='<p class="error">З’єднання ще не готове. <button type="button" class="secondary">Спробувати ще раз</button></p>';
    root.querySelector('button').onclick=()=>this.mount(root,kind);
    return;
   }
   if(!sections.has(root))sections.set(root,kind==='chat'?chat(root):forum(root));
   sections.get(root)();
  }
 };
})();
