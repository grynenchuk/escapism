import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
import './spark-social.js?v=2';
const client = createClient('https://ylkwawistcdgfyqksvum.supabase.co','sb_publishable_PQUFqW9OY7t_O5kNINR4GA_3sfmyrWM',{auth:{flowType:'pkce',detectSessionInUrl:true}});
const transientDbError=e=>e&&(e.code==='PGRST001'||[502,503,504].includes(Number(e.status)));
async function retryTransientRead(read){let result=await read();if(transientDbError(result.error)){await new Promise(resolve=>setTimeout(resolve,220));result=await read()}return result}
async function discussionResult(request) {
 const {data,error}=await request;
 if(error)throw error;
 return data;
}
async function discussionStats(rows,rpc) {
 if(!rows.length)return rows;
 const stats=await discussionResult(client.rpc(rpc,{p_ids:rows.map(row=>row.id)}));
 const byId=new Map(stats.map(row=>[row.id,row]));
 return rows.map(row=>({...row,score:byId.get(row.id)?.score??0,my_vote:byId.get(row.id)?.my_vote??0}));
}
const sharedChatFields='id,author_id,author_label,body,created_at,edited_at,reply_to,message_color';
async function sharedChatAuthors(rows){
 if(!account||!rows.length)return rows;
 const ids=[...new Set(rows.map(row=>row.author_id))];
 const {data}=await client.from('esc_public_profiles').select('user_id,photo').in('user_id',ids);
 const photos=new Map((data||[]).map(profile=>[profile.user_id,profile.photo]));
 return rows.map(row=>({...row,photo:photos.get(row.author_id)??null}));
}
async function forumTopicAuthors(rows){
 if(!account||!rows.length)return rows;
 const ids=[...new Set(rows.map(row=>row.author_id).filter(Boolean))];
 if(!ids.length)return rows;
 const {data}=await client.from('esc_public_profiles').select('user_id,alias,photo').in('user_id',ids).eq('is_public',true);
 const profiles=new Map((data||[]).map(profile=>[profile.user_id,profile]));
 return rows.map(row=>({...row,author:profiles.get(row.author_id)}));
}
window.escapismChangeComment=async (type,id,body)=>{
 const table={post:'esc_post_feedback',reply:'esc_feedback_replies',group:'esc_group_post_comments',forum:'esc_forum_replies',article:'esc_article_comments'}[type];
 if(!account||!table)throw Error('Comment unavailable');
 const values=body===null?{body:'Коментар видалено',deleted_at:new Date().toISOString()}:{body};
 const {data,error}=await client.from(table).update(values).eq('id',id)
  .eq(type==='forum'?'author_id':'user_id',account.id).is('deleted_at',null).select('id').maybeSingle();
 if(error||!data)throw error||Error('Comment unavailable');
};
window.escapismDiscussionsApi={
 signedIn:()=>Boolean(account),
 async topics(sort,category,offset){
  const rows=await discussionResult(client.rpc('esc_forum_list',{p_sort:sort,p_category:category||null,p_offset:offset}));
  if(!rows.length)return rows;
  const {data}=await client.from('esc_forum_topics').select('id,author_id').in('id',rows.map(row=>row.id));
  const authors=new Map((data||[]).map(row=>[row.id,row.author_id]));
  return forumTopicAuthors(rows.map(row=>({...row,author_id:authors.get(row.id)})));
 },
 async newTopic(title,body,category){
  const row=await discussionResult(client.from('esc_forum_topics').insert({title,body,category}).select('id,title,body,category,author_id,author_label,created_at').single());
  const [topic]=await forumTopicAuthors([row]).catch(()=>[row]);
  return topic;
 },
 replies:async(topic,offset)=>discussionStats(await discussionResult(client.from('esc_forum_replies').select('id,parent_id,author_id,author_label,body,created_at,deleted_at').eq('topic_id',topic).order('created_at').order('id').range(offset,offset+99)),'esc_forum_reply_votes_stats'),
 reply:(topic_id,parent_id,body)=>discussionResult(client.from('esc_forum_replies').insert({topic_id,parent_id,body}).select('id,parent_id,author_id,author_label,body,created_at').single()),
 vote:(id,value)=>discussionResult(client.rpc('esc_forum_set_vote',{p_topic:id,p_value:value})),
 replyVote:(id,value)=>discussionResult(client.rpc('esc_forum_reply_votes_set',{p_id:id,p_value:value})),
 chatReactionProfiles:(id,offset)=>discussionResult(client.rpc('esc_chat_reaction_profiles',{p_id:id,p_offset:offset})),
 chatLike:(id,value)=>discussionResult(client.rpc('esc_chat_reactions_set',{p_id:id,p_value:value})),
 async messages(){
  const rows=await discussionResult(client.from('esc_shared_chat').select(sharedChatFields).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(50));
  const byId=new Map(rows.map(row=>[row.id,row]));
  const missing=[...new Set(rows.map(row=>row.reply_to).filter(id=>id&&!byId.has(id)))];
  const [parents,enriched,stats]=await Promise.all([
   missing.length?discussionResult(client.from('esc_shared_chat').select('id,author_label,body').in('id',missing)):Promise.resolve([]),
   sharedChatAuthors(rows),
   discussionStats(rows,'esc_chat_reactions_stats')
  ]);
  parents.forEach(parent=>byId.set(parent.id,parent));
  const photos=new Map(enriched.map(row=>[row.id,row.photo]));
  return stats.map(row=>({...row,photo:photos.get(row.id)??null,quoted:row.reply_to?byId.get(row.reply_to)??null:null}));
 },
 async message(body,reply_to,message_color='burgundy'){
  const allowed=['burgundy','olive','blue','violet','amber'];if(!allowed.includes(message_color))message_color='burgundy';
  const row=await discussionResult(client.from('esc_shared_chat').insert({body,reply_to,message_color}).select(sharedChatFields).single());
  const [enriched]=await sharedChatAuthors([row]).catch(()=>[row]);
  return enriched;
 },
 async editMessage(id,body){
  const row=await discussionResult(client.rpc('esc_shared_chat_edit',{p_id:id,p_body:body}));
  const [enriched]=await sharedChatAuthors([row]).catch(()=>[row]);
  return enriched;
 },
 async deleteMessage(id){return discussionResult(client.rpc('esc_shared_chat_delete',{p_id:id}));},
 subscribe(onMessage,onStatus){
  const channel=client.channel('esc-shared-chat').on('postgres_changes',{event:'*',schema:'public',table:'esc_shared_chat'},onMessage).subscribe(onStatus);
  return ()=>void client.removeChannel(channel);
 }
};
window.escapismResolveShare=async(kind,value)=>{let {data,error}=await client.rpc('esc_resolve_share',{p_kind:kind,p_value:value});if(error)throw error;return data};
window.escapismSetShareSlug=async(kind,id,slug)=>{let {error}=await client.rpc('esc_set_share_slug',{p_kind:kind,p_id:id,p_slug:slug});if(error)throw error};
window.escapismGuestRead=async(name,args={})=>{if(!['esc_guest_posts','esc_guest_events','esc_guest_contests','esc_guest_literary'].includes(name))throw Error('invalid');let {data,error}=await client.rpc(name,args);if(error)throw error;return data||[]};
const box=document.querySelector('#auth-controls');
const guestKey='escapism-prototype-v1';
let account=null, syncing=false, queued=null, generation=0, sessionStateReady=true, pendingLocalStateSave=false;
function authReady(){
 const first=document.body.classList.contains('auth-loading');
 document.body.classList.remove('auth-loading');
 if(first&&!document.body.matches('.signed-in,.guest-browsing')&&!escShareIntent())window.escapismAnalytics?.view('home');
}
function setStatus(message,isError=false){const el=document.querySelector('#cloud-status');if(el){el.textContent=message;el.classList.toggle('error',isError);el.classList.toggle('busy',!isError&&/Зберігаємо|Зачекай|Переходимо/.test(message))}}
function signedOut(){document.body.classList.remove('signed-in');window.escapismRestoreLandingApp?.();let invite=new URL(location.href).searchParams.get('mafia-room');if(typeof invite==='string'&&/^[0-9a-f-]{36}$/i.test(invite))try{sessionStorage.setItem('escapism-mafia-room-intent',invite)}catch{}box.innerHTML='<span id="cloud-status" class="cloud-status"></span>';window.escapismStart=async()=>{let section=new URL(location.href).searchParams.get('section');if(section)try{sessionStorage.setItem('escapism-section-intent',section)}catch{}let referral=new URL(location.href).searchParams.get('ref');if(referral)try{sessionStorage.setItem('escapism-referral-code',referral.trim().toUpperCase())}catch{}escRememberShare();setStatus('Переходимо до Google…');if(new URL(location.href).searchParams.get('author')==='5cbbb5f9-52b7-45fc-997e-7579d2270c60'){try{sessionStorage.setItem('escapism-author-intent','5cbbb5f9-52b7-45fc-997e-7579d2270c60')}catch{}}let intent=new URL(location.href).searchParams.get('notification');if(['messages','friends','notifications','contests','home','mafia'].includes(intent))try{sessionStorage.setItem('escapism-push-intent',intent);if(intent==='contests'){const params=new URL(location.href).searchParams;const contest=params.get('contest'),round=params.get('round');if(contest&&round)sessionStorage.setItem('escapism-contest-intent',JSON.stringify({contest,round}));}}catch{}await window.escapismAnalytics?.authStart().catch(()=>{});const {error}=await client.auth.signInWithOAuth({provider:'google',options:{redirectTo:location.origin+'/'}});if(error){setStatus('Не вдалося почати вхід. Спробуй ще раз.',true);return false}return true}}
function signedIn(){document.body.classList.remove('guest-browsing');document.body.classList.add('signed-in');box.innerHTML='<span id="cloud-status" class="cloud-status">Завантажуємо…</span><button type="button" class="header-notifications" id="header-notifications" aria-label="Сповіщення" title="Сповіщення"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16h12l-1.5-2v-4a4.5 4.5 0 0 0-9 0v4zM10 19a2 2 0 0 0 4 0"/></svg><span class="header-notice-count" hidden></span></button><button type="button" class="auth-button" id="google-signout">Вийти</button>';window.escapismStart=()=>document.querySelector('#app').scrollIntoView({behavior:'smooth'});document.querySelector('#header-notifications').onclick=()=>navigateCommunity('notifications');document.querySelector('#google-signout').onclick=async()=>{if(syncing||queued){setStatus('Зачекай, поки завершиться збереження.',true);return}try{if(window.escapismDisablePush)await window.escapismDisablePush(window.escapismSocial)}catch{setStatus('Не вдалося вимкнути сповіщення на цьому пристрої. Перевір з’єднання і спробуй знову.',true);return}const {error}=await client.auth.signOut();if(error)setStatus('Не вдалося вийти. Спробуй ще раз.',true)}}
async function flush(){if(syncing||!queued)return;syncing=true;while(queued){const item=queued;queued=null;const {error}=await client.from('author_state').upsert({user_id:item.userId,content:item.content,updated_at:new Date().toISOString()});if(error){if(item.generation===generation){setStatus('Не збережено в хмарі. Дані є в цьому браузері.',true)}syncing=false;return}if(item.generation===generation)setStatus('Збережено в хмарі')}syncing=false}
window.escapismCloudDelete=async()=>{if(!account)return true;if(syncing||queued){setStatus('Дочекайся завершення збереження.',true);return false}const {error}=await client.from('author_state').delete().eq('user_id',account.id);if(error){setStatus('Не вдалося видалити дані з хмари.',true);return false}return true};
window.escapismCloudSave=(content)=>{if(!account)return;if(!sessionStateReady){pendingLocalStateSave=true;return}queued={userId:account.id,content:structuredClone(content),generation};setStatus('Зберігаємо…');void flush()};
async function applySession(session){
 stopPresence();window.escapismCommunityCount=null;window.escapismContestCount=0;window.escapismDuelCount=0;window.escapismFriendIds=[];window.escapismUnread=0;window.escapismFriendCount=0;window.escapismMessageUnread=0;generation++;const turn=generation;account=null;window.escapismSignedIn=false;queued=null;sessionStateReady=true;pendingLocalStateSave=false;
 if(!session?.user){const browsing=document.body.classList.contains('guest-browsing');signedOut();if(!browsing)window.escapismSwitchState(guestKey,readLocal(guestKey));authReady();if(escShareIntent())void window.escapismOpenShare();return}
 signedIn();const user=session.user,accountKey=guestKey+':'+user.id,localAtStart=readLocal(accountKey),firstVisit=window.escapismFirstVisit?.(user);account=user;window.escapismSignedIn=true;window.escapismApplyPreferredFont?.();
 if(localAtStart){sessionStateReady=false;window.escapismSwitchState(accountKey,localAtStart,firstVisit);authReady();setStatus('Оновлюємо простір…')}
 const {data,error}=await client.from('author_state').select('content').eq('user_id',user.id).maybeSingle();if(turn!==generation)return;
 if(error){sessionStateReady=false;setStatus('Не вдалося синхронізувати хмарну копію. Локальні дані залишилися доступні.',true);if(!localAtStart)document.querySelector('#screen').innerHTML='<div class="panel"><h3>Не вдалося завантажити дані.</h3><p>Перевір з’єднання та онови сторінку. Збережені дані не змінено.</p></div>';authReady();return}
 sessionStateReady=true;startPresence(user.id);void client.rpc('esc_record_activity_day').then(()=>{});let content=data?.content||null,currentLocal=readLocal(accountKey),selected=content,saveSelectedLocal=false,replaceDisplayedState=!localAtStart;
 if(content&&currentLocal&&!sameContent(currentLocal,content)){
  if(localAtStart&&sameContent(content,localAtStart)&&!sameContent(currentLocal,localAtStart)){selected=currentLocal;saveSelectedLocal=true}
  else if(confirm('Знайдено різні версії у хмарі та в цьому браузері. Натисни OK, щоб відновити локальну версію і зберегти її у хмарі; або Скасувати, щоб відкрити хмарну. Обидві версії залишаться в браузері.')){localStorage.setItem(accountKey+':cloud-backup',JSON.stringify(content));selected=currentLocal;saveSelectedLocal=true}
  else{localStorage.setItem(accountKey+':local-backup',JSON.stringify(currentLocal));localStorage.setItem(accountKey,JSON.stringify(content));selected=content;replaceDisplayedState=true;pendingLocalStateSave=false}
 }else if(!content&&currentLocal){selected=currentLocal;saveSelectedLocal=true}
 if(!selected){const guest=readLocal(guestKey);if(guest&&confirm('Знайдено персонажа, створеного в цьому браузері. Перенести його та його твори у твій акаунт? Локальна копія залишиться в браузері.')){selected=guest;saveSelectedLocal=true}}
 if(escShareIntent())escRememberShare();currentLocal=readLocal(accountKey);
 if(replaceDisplayedState||!sameContent(selected,currentLocal)){window.escapismSwitchState(accountKey,selected,firstVisit);authReady()}
 if(saveSelectedLocal||pendingLocalStateSave){const latest=readLocal(accountKey);if(latest)window.escapismCloudSave(latest)}
 if(typeof refreshNoticeCount==='function')void refreshNoticeCount();const hasPushDestination=new URL(location.href).searchParams.has('notification')||new URL(location.href).searchParams.has('mafia-room')||sessionStorage.getItem('escapism-push-intent')||sessionStorage.getItem('escapism-mafia-room-intent');if(window.openPushDestination)window.openPushDestination();if(!hasPushDestination&&window.escapismHasCommunityGuestIntent?.())void window.escapismAfterGuestLogin?.(user);else if(escShareIntent())void window.escapismOpenShare();else if(window.escapismHasWaldenIntent?.())void window.escapismOpenWalden?.();else if(!hasPushDestination)void window.escapismAfterGuestLogin?.(user);if(!saveSelectedLocal&&!pendingLocalStateSave)setStatus(data?'Синхронізовано':'Увійшли через Google')
}
function canonicalValue(value){if(Array.isArray(value))return value.map(canonicalValue);if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonicalValue(value[k])]));return value}
function sameContent(a,b){return JSON.stringify(canonicalValue(a))===JSON.stringify(canonicalValue(b))}
function readLocal(k){try{return JSON.parse(localStorage.getItem(k))}catch{return null}}
function clearOAuthCredentialsFromUrl(){let url=new URL(location.href),changed=url.searchParams.has('code');if(changed)url.searchParams.delete('code');let hash=new URLSearchParams(url.hash.startsWith('#')?url.hash.slice(1):url.hash);for(const key of ['access_token','refresh_token','token_type','expires_in','expires_at','provider_token','provider_refresh_token'])if(hash.has(key)){hash.delete(key);changed=true}if(changed)history.replaceState(history.state,'',url.pathname+url.search+(hash.size?'#'+hash.toString():''))}
signedOut();setTimeout(()=>{if(document.body.classList.contains('auth-loading')){authReady();setStatus('Не вдалося перевірити вхід. Онови сторінку.',true)}},15000);client.auth.onAuthStateChange((event,session)=>{if(session&&(event==='SIGNED_IN'||event==='INITIAL_SESSION'))clearOAuthCredentialsFromUrl();if(event==='TOKEN_REFRESHED'||event==='USER_UPDATED')return;if(event==='SIGNED_IN'&&account?.id===session?.user?.id)return;setTimeout(()=>void applySession(session),0)});
// Окремі публічні таблиці: особистий author_state ніколи не читається іншими авторами.
window.escapismSocial={
 async deleteAccount(){
  if(!account)throw Error('Sign in required');
  const userId=account.id,accountKey=guestKey+':'+userId;
  const {data,error}=await client.functions.invoke('esc-delete-account',{body:{}});
  if(error)throw error;
  try{for(let i=localStorage.length-1;i>=0;i--){const key=localStorage.key(i);if(key===accountKey||key?.startsWith(accountKey+':'))localStorage.removeItem(key)}}catch{}
  const {error:signOutError}=await client.auth.signOut({scope:'local'});
  if(signOutError)throw signOutError;
  return data;
 },
 async mafiaList(){let {data,error}=await client.rpc('esc_lit_mafia_list');if(error)throw error;return data||[]},
 async mafiaCreate(title,scheduledAt,maxPlayers){let {data,error}=await client.rpc('esc_lit_mafia_create',{p_title:title,p_scheduled_at:scheduledAt,p_max_players:maxPlayers});if(error)throw error;return data},
 async mafiaInterest(room,interested){let {error}=await client.rpc('esc_lit_mafia_interest',{p_room:room,p_interested:interested});if(error)throw error},
 async mafiaSetModerator(room,user){let {error}=await client.rpc('esc_lit_mafia_set_moderator',{p_room:room,p_user:user});if(error)throw error},
 async mafiaStart(room){let {error}=await client.rpc('esc_lit_mafia_start',{p_room:room});if(error)throw error},
 async mafiaAction(room,action,target){let {error}=await client.rpc('esc_lit_mafia_action',{p_room:room,p_action:action,p_target:target});if(error)throw error},
 async mafiaVote(room,target){let {error}=await client.rpc('esc_lit_mafia_vote',{p_room:room,p_target:target});if(error)throw error},
 async mafiaAdvance(room){let {error}=await client.rpc('esc_lit_mafia_advance',{p_room:room});if(error)throw error},
 async mafiaSendMessage(room,body){let {error}=await client.rpc('esc_lit_mafia_send_message',{p_room:room,p_body:body});if(error)throw error},
 async mafiaCancel(room){let {error}=await client.rpc('esc_lit_mafia_cancel',{p_room:room});if(error)throw error},
 async mafiaLeave(room){let {error}=await client.rpc('esc_lit_mafia_leave',{p_room:room});if(error)throw error},
 async mafiaRestart(room){let {error}=await client.rpc('esc_lit_mafia_restart',{p_room:room});if(error)throw error},
 async mafiaFinish(room){let {error}=await client.rpc('esc_lit_mafia_finish',{p_room:room});if(error)throw error},
 async mafiaSetSettings(room,settings){let {error}=await client.rpc('esc_lit_mafia_set_settings',{p_room:room,p_night_seconds:settings.night_seconds,p_discussion_seconds:settings.discussion_seconds,p_voting_seconds:settings.voting_seconds,p_game_minutes:settings.game_minutes,p_rules:settings.rules,p_role_names:settings.role_names,p_enabled_roles:settings.enabled_roles,p_chat_all_phases:settings.chat_all_phases});if(error)throw error},
 async mafiaRoom(room){let {data,error}=await client.rpc('esc_lit_mafia_room',{p_room:room});if(error)throw error;return data},
 async adminPostHog(){
  const {data,error}=await client.functions.invoke('esc-admin-posthog',{body:{}});
  if(error)throw error;
  return data;
 },
 async adminActivityStats(){let {data,error}=await client.rpc('esc_admin_activity_stats');if(error)throw error;return data},
 async adminFindUsers(query){let {data,error}=await client.rpc('esc_admin_find_users',{p_query:query});if(error)throw error;return data||[]},
 async adminSparkHistory(){let {data,error}=await client.rpc('esc_admin_spark_history');if(error)throw error;return data||[]},
 async adminSparkAdjust(user,amount,reason,request){let {data,error}=await client.rpc('esc_admin_sparks_adjust',{p_user:user,p_amount:amount,p_reason:reason,p_request:request});if(error)throw error;return data},
 async repostCounts(kind,ids){if(!ids.length)return [];let {data,error}=await client.rpc('esc_repost_counts',{p_kind:kind,p_ids:ids});if(error)throw error;return data||[]},
 async repostRows(){let {data,error}=await client.from('esc_reposts').select('id,user_id,post_id,group_post_id,scope,created_at').order('created_at',{ascending:false}).limit(200);if(error)throw error;return data||[]},
 async setRepost(kind,id,scope){if(!account)throw Error('Увійди через Google');let field=kind==='group'?'group_post_id':'post_id';if(scope===null){let {error}=await client.from('esc_reposts').delete().eq('user_id',account.id).eq(field,id);if(error)throw error;return}let found=await client.from('esc_reposts').select('id').eq('user_id',account.id).eq(field,id).maybeSingle();if(found.error)throw found.error;let result=found.data?await client.from('esc_reposts').update({scope}).eq('id',found.data.id):await client.from('esc_reposts').insert({user_id:account.id,[field]:id,scope});if(result.error)throw result.error},
 async wallPin(kind,id){let {data,error}=await client.from('esc_wall_pins').select('post_id').eq('kind',kind).eq('wall_id',id).maybeSingle();if(error)throw error;return data?.post_id||null},
 async setWallPin(kind,id,post){let {error}=await client.rpc('esc_set_wall_pin',{p_kind:kind,p_wall:id,p_post:post});if(error)throw error},
 async groupPostById(id){let {data,error}=await client.from('esc_lit_group_posts').select('id,community_id,body,image,attachment_path,attachment_name,attachment_mime,attachment_size,author_id,posted_as_community,created_at,esc_public_profiles!esc_lit_group_posts_author_id_fkey(alias,photo),esc_literary_communities(name,photo)').eq('id',id).maybeSingle();if(error)throw error;if(!data)return null;return {...data,group_name:data.esc_literary_communities?.name||'Спільнота',group_photo:data.esc_literary_communities?.photo||null,author_alias:data.esc_public_profiles?.alias||'Автор'}},

 async legalConsent(){if(!account)throw Error('Увійди через Google');let {data,error}=await client.from('esc_legal_consents').select('document').eq('user_id',account.id).eq('version','2026-11-03');if(error)throw error;return ['terms','privacy'].every(d=>(data||[]).some(x=>x.document===d))},
 async acceptLegalDocuments(){if(!account)throw Error('Увійди через Google');let {error}=await client.rpc('esc_accept_legal_documents');if(error)throw error},
 async messagePrivacy(){let {data,error}=await client.rpc('esc_get_message_privacy');if(error)throw error;return data},
 async setMessagePrivacy(p_value){let {error}=await client.rpc('esc_set_message_privacy',{p_value});if(error)throw error},
 async canMessage(p_recipient){let {data,error}=await client.rpc('esc_can_message',{p_recipient});if(error)throw error;return data===true},
 async mySessions(){let {data,error}=await client.rpc('esc_my_sessions');if(error)throw error;return data||[]},
 async sendSupport(p_kind,p_body){let {error}=await client.rpc('esc_support_send',{p_kind,p_body});if(error)throw error},
 async registeredUserCount(){let {data,error}=await client.rpc('esc_registered_user_count');if(error)throw error;return data},
 async feedbackReplyNotices(){let {data,error}=await client.rpc('esc_feedback_reply_notices');if(error)throw error;return (data||[]).map(x=>({...x,kind:'feedback_reply',esc_public_profiles:{alias:x.alias}}))},
 async supportInbox(){let {data,error}=await client.rpc('esc_support_inbox');if(error)throw error;return data||[]},
 async pushPublicKey(){const {data,error}=await client.rpc('esc_push_public_key');if(error)throw error;return data},
 async pushPreferences(){const {data,error}=await client.rpc('esc_push_get_preferences');if(error)throw error;return data},
 async setPushPreferences(p_values){const {error}=await client.rpc('esc_push_set_preferences',{p_values});if(error)throw error},
 async isPushRegistered(p_endpoint){return discussionResult(client.rpc('esc_push_device_registered',{p_endpoint}))},
 async registerPush(sub){const {error}=await client.rpc('esc_push_register',{p_endpoint:sub.endpoint,p_p256dh:sub.keys?.p256dh,p_auth:sub.keys?.auth});if(error)throw error},
 async unregisterPush(p_endpoint){const {error}=await client.rpc('esc_push_unregister',{p_endpoint});if(error)throw error},
 async featuredAuthors(){let {data,error}=await client.rpc('esc_featured_authors');if(error)throw error;return data||{}},
 async activeReader(){let {data,error}=await client.rpc('esc_reader_of_week');if(error)throw error;return data||null},
 async profileAppearance(user){return discussionResult(client.rpc('esc_profile_appearance',{p_user:user}));},
 async saveProfileAppearance(value){return discussionResult(client.rpc('esc_profile_appearance_save_v2',{p_palette:value.palette,p_cover:value.cover,p_frame:value.frame,p_texture:value.texture,p_cover_path:value.cover_path,p_background_path:value.background_path}));},
 async uploadProfileCover(blob){
  if(!account)throw Error('Sign in required');
  const path=account.id+'/'+escPostUUID()+'.jpg';
  await discussionResult(client.storage.from('esc-profile-covers').upload(path,blob,{contentType:'image/jpeg',upsert:false}));
  return path;
 },
 async profileCoverUrl(path){const data=await discussionResult(client.storage.from('esc-profile-covers').createSignedUrl(path,120));return data.signedUrl;},
 async removeProfileCover(path){return discussionResult(client.storage.from('esc-profile-covers').remove([path]));},
 async myProfile(){if(!account)throw Error('Увійди через Google.');const {data,error}=await client.from('esc_public_profiles').select('*').eq('user_id',account.id).maybeSingle();if(error)throw error;return data},
 async books(authorId=null){if(!account)throw Error('Увійди через Google.');let q=client.from('esc_author_books').select('*').order('updated_at',{ascending:false}).limit(100);if(authorId==='public-directory'){q=q.eq('status','published')}else if(authorId){q=q.eq('author_id',authorId).eq('status','published')}else q=q.eq('author_id',account.id);let {data,error}=await q;if(error)throw error;let rows=data||[],ids=[...new Set(rows.map(x=>x.author_id))],profiles=ids.length?await client.from('esc_public_profiles').select('user_id,alias,name,photo,is_public').in('user_id',ids):{data:[],error:null};if(profiles.error)throw profiles.error;let byId=new Map((profiles.data||[]).filter(x=>x.is_public).map(x=>[x.user_id,x]));return rows.filter(x=>authorId===null||x.author_id===account.id||byId.has(x.author_id)).map(x=>({...x,author:byId.get(x.author_id)||null}))},
 async bookEngagementCounts(bookIds){if(!account)throw Error('Увійди через Google.');let {data,error}=await client.rpc('esc_book_engagement_counts',{p_books:bookIds});if(error)throw error;return data||[]},
 async registerBookView(bookId){if(!account)throw Error('Увійди через Google.');let {data,error}=await client.rpc('esc_book_register_view',{p_book:bookId});if(error)throw error;return data?.[0]||data},
 async saveBook(book){if(!account)throw Error('Увійди через Google.');let row={author_id:account.id,title:book.title,description:book.description||'',cover:book.cover||null,literary_direction:book.literary_direction||null,literary_genre:book.literary_genre||null,publication_mode:book.publication_mode||'online',publisher:book.publisher||'',edition_info:book.edition_info||'',isbn:book.isbn||'',purchase_url:book.purchase_url||'',reading_url:book.reading_url||'',status:book.status||'draft',rights_confirmed:!!book.rights_confirmed,updated_at:new Date().toISOString()};if(book.id)row.id=book.id;let {data,error}=await client.from('esc_author_books').upsert(row).select('*').single();if(error)throw error;return data},
 async isBookSaved(bookId){if(!account)throw Error('Увійди через Google.');let {data,error}=await client.from('esc_book_saves').select('book_id').eq('user_id',account.id).eq('book_id',bookId).limit(1);if(error)throw error;return !!data?.length},
 async toggleBookSave(bookId,saved=false){if(!account)throw Error('Увійди через Google.');let result=saved?await client.from('esc_book_saves').delete().eq('user_id',account.id).eq('book_id',bookId):await client.from('esc_book_saves').insert({user_id:account.id,book_id:bookId});if(result.error)throw result.error},
 async savedBooks(){if(!account)throw Error('Увійди через Google.');let saved=await client.from('esc_book_saves').select('book_id').eq('user_id',account.id).order('created_at',{ascending:false}).limit(100);if(saved.error)throw saved.error;let ids=(saved.data||[]).map(x=>x.book_id);if(!ids.length)return [];let result=await client.from('esc_author_books').select('*').in('id',ids).eq('status','published');if(result.error)throw result.error;let rows=result.data||[],authorIds=[...new Set(rows.map(x=>x.author_id))],profiles=authorIds.length?await client.from('esc_public_profiles').select('user_id,alias,name,photo,is_public').in('user_id',authorIds).eq('is_public',true):{data:[],error:null};if(profiles.error)throw profiles.error;let byId=new Map((profiles.data||[]).map(x=>[x.user_id,x]));return ids.map(id=>(rows||[]).find(x=>x.id===id)).filter(x=>x&&byId.has(x.author_id)).map(x=>({...x,author:byId.get(x.author_id)}))},
 async deleteBook(id){if(!account)throw Error('Увійди через Google.');let {error}=await client.from('esc_author_books').delete().eq('id',id).eq('author_id',account.id);if(error)throw error},
 async bookReadingProgress(bookId){if(!account)return null;return discussionResult(client.from('esc_book_reading_progress').select('position,updated_at').eq('user_id',account.id).eq('book_id',bookId).maybeSingle());},
 async saveBookReadingProgress(bookId,position,updatedAt){if(!account)return false;return discussionResult(client.rpc('esc_book_save_reading_progress',{p_book:bookId,p_position:position,p_updated:updatedAt}));},
 async bookChapters(bookId){if(!account)throw Error('Увійди через Google.');let {data,error}=await client.from('esc_book_chapters').select('*').eq('book_id',bookId).order('sort_order');if(error)throw error;return data||[]},
 async saveBookChapter(bookId,chapter){if(!account)throw Error('Увійди через Google.');let {data,error}=await client.rpc('esc_book_save_chapter',{p_book:bookId,p_chapter:chapter.id||null,p_title:chapter.title||'',p_body:chapter.body||'',p_order:chapter.sort_order||0,p_status:chapter.status||'draft',p_written_on:new Date().toLocaleDateString('en-CA')});if(error)throw error;return data},
 async deleteBookChapter(id){if(!account)throw Error('Увійди через Google.');let {error}=await client.from('esc_book_chapters').delete().eq('id',id).eq('author_id',account.id);if(error)throw error},
 async bookCharacters(bookId){if(!account)throw Error('Увійди через Google.');let [c,l,b]=await Promise.all([client.from('esc_book_characters').select('*').eq('book_id',bookId).order('created_at'),client.from('esc_book_character_links').select('*').eq('book_id',bookId),client.from('esc_author_books').select('character_board_width,character_board_height').eq('id',bookId).maybeSingle()]);if(c.error||l.error||b.error)throw c.error||l.error||b.error;return {characters:c.data||[],links:l.data||[],board:b.data||null}},
 async expandBookCharacterBoard(bookId,width,height,positions){if(!account)throw Error('Увійди через Google.');let {error}=await client.rpc('esc_book_expand_character_board',{p_book:bookId,p_width:Math.round(width),p_height:Math.round(height),p_positions:positions});if(error)throw error},
 async updateBookCharacterTypeColor(bookId,type,color){if(!account)throw Error('Увійди через Google.');let {error}=await client.from('esc_book_characters').update({type_color:color,updated_at:new Date().toISOString()}).eq('book_id',bookId).eq('author_id',account.id).eq('character_type',type);if(error)throw error},
 async saveBookCharacter(bookId,character){if(!account)throw Error('Увійди через Google.');let row={book_id:bookId,author_id:account.id,name:character.name,role:character.role||'',character_type:character.character_type||'Персонаж',type_color:character.type_color||'#8b2938',description:character.description||'',arc:character.arc||'',board_x:character.board_x??null,board_y:character.board_y??null,updated_at:new Date().toISOString()};if(character.id)row.id=character.id;let {data,error}=await client.from('esc_book_characters').upsert(row).select('*').single();if(error)throw error;return data},
 async updateBookCharacterPosition(id,x,y){if(!account)throw Error('Увійди через Google.');let {error}=await client.from('esc_book_characters').update({board_x:Math.max(0,Math.min(100,Number(x))),board_y:Math.max(0,Math.min(100,Number(y))),updated_at:new Date().toISOString()}).eq('id',id).eq('author_id',account.id);if(error)throw error},
 async addBookCharacterLink(bookId,from,to,relation,importance=2){if(!account)throw Error('Увійди через Google.');let {error}=await client.from('esc_book_character_links').insert({book_id:bookId,author_id:account.id,from_character:from,to_character:to,relation,importance:Math.max(1,Math.min(3,Number(importance)||2))});if(error)throw error},
 async deleteBookCharacterLink(id){if(!account)throw Error('Увійди через Google.');let {error}=await client.from('esc_book_character_links').delete().eq('id',id).eq('author_id',account.id);if(error)throw error},
 async deleteBookCharacter(id){if(!account)throw Error('Увійди через Google.');let {error}=await client.from('esc_book_characters').delete().eq('id',id).eq('author_id',account.id);if(error)throw error},
 async bookOutline(bookId){if(!account)throw Error('Увійди через Google.');let {data,error}=await client.from('esc_book_outline_nodes').select('*').eq('book_id',bookId).eq('author_id',account.id).order('sort_order').order('created_at');if(error)throw error;return data||[]},
 async saveBookOutlineNode(bookId,node){if(!account)throw Error('Увійди через Google.');let row={book_id:bookId,author_id:account.id,parent_id:node.parent_id||null,node_type:node.node_type,title:String(node.title||'').trim(),summary:String(node.summary||''),sort_order:Number(node.sort_order)||0,updated_at:new Date().toISOString()};if(node.id)row.id=node.id;let {data,error}=await client.from('esc_book_outline_nodes').upsert(row).select('*').single();if(error)throw error;return data},
 async deleteBookOutlineNode(id){if(!account)throw Error('Увійди через Google.');let {error}=await client.from('esc_book_outline_nodes').delete().eq('id',id).eq('author_id',account.id);if(error)throw error},
 async writingSessions(bookId=null){if(!account)throw Error('Увійди через Google.');let q=client.from('esc_writing_sessions').select('id,book_id,chapter_id,written_on,words_added,minutes,note,created_at').eq('author_id',account.id).order('written_on',{ascending:false}).limit(500);if(bookId)q=q.eq('book_id',bookId);let {data,error}=await q;if(error)throw error;return data||[]},
 async writingProgress(){if(!account)throw Error('Увійди через Google.');let {data,error}=await client.rpc('esc_writing_progress');if(error)throw error;return data},
 async setWritingDailyGoal(goal){if(!account)throw Error('Увійди через Google.');let {data,error}=await client.rpc('esc_writing_set_daily_goal',{p_goal:Number(goal)});if(error)throw error;return data},
 async commentBlocklist(){
  const {data,error}=await client.from('esc_comment_blocks')
   .select('blocked_id,esc_public_profiles!esc_comment_blocks_blocked_id_fkey(alias)').eq('owner_id',account.id);
  if(error)throw error;
  return data||[];
 },
 async setCommentBlock(id,value){
  const q=client.from('esc_comment_blocks');
  const {error}=await (value?q.insert({blocked_id:id}):q.delete().eq('owner_id',account.id).eq('blocked_id',id));
  if(error)throw error;
 },
 async discoverySearch(query){
  const pattern='%'+query.replace(/[\\%_]/g,'\\$&')+'%';
  const profiles=()=>client.from('esc_public_profiles').select('user_id,alias,name,photo').eq('is_public',true);
  const results=await Promise.allSettled([
   client.from('esc_public_posts').select('id,body').ilike('body',pattern).order('created_at',{ascending:false}).limit(12),
   profiles().ilike('alias',pattern).limit(12),
   profiles().ilike('name',pattern).limit(12),
   client.rpc('esc_duels_list'),
   client.rpc('esc_duel_archive_list')
  ]);
  const rows=index=>results[index].status==='fulfilled'&&!results[index].value.error?results[index].value.data||[]:[];
  return {posts:rows(0),authors:[...new Map([...rows(1),...rows(2)].map(row=>[row.user_id,row])).values()],
   duels:[...new Map([...rows(3),...rows(4)].filter(row=>row.topic?.toLocaleLowerCase('uk').includes(query.toLocaleLowerCase('uk'))).map(row=>[row.id,row])).values()].slice(0,20)};
 },
 async visibleFriends(authorId){
  const {data,error}=await client.rpc('esc_visible_friends',{p_author:authorId});
  if(error)throw error;return data||[];
 },
 async friendVisibility(){
  const {data,error}=await client.from('esc_public_profiles').select('friend_list_privacy').eq('user_id',account.id).maybeSingle();
  if(error)throw error;return data?.friend_list_privacy??'everyone';
 },
 async saveFriendVisibility(value){
  const {data,error}=await client.from('esc_public_profiles').update({friend_list_privacy:value}).eq('user_id',account.id).select('user_id').maybeSingle();
  if(error||!data)throw error||Error('Profile unavailable');
 },
 async subscriberCount(authorId){
  const {data,error}=await client.rpc('esc_author_subscriber_count',{p_author:authorId});
  if(error)throw error;return data;
 },
 async feedFollowedAuthors(){
  const [follows,links]=await Promise.all([this.followedAuthors().catch(()=>[]),this.friends().catch(()=>[])]);
  const me=this.myId();
  return [...new Set([...follows,...links.filter(link=>link.status==='accepted').map(link=>link.requester===me?link.addressee:link.requester)])];
 },
 async followedAuthors(){
  const {data,error}=await client.from('esc_author_follows').select('author_id');
  if(error)throw error;return (data||[]).map(row=>row.author_id);
 },
 async setAuthorFollow(authorId,value){
  const q=client.from('esc_author_follows');
  const {error}=await (value?q.insert({author_id:authorId}):q.delete().eq('follower_id',account.id).eq('author_id',authorId));
  if(error)throw error;
 },
 async articleIsSaved(id){
  const {data,error}=await client.from('esc_article_saves').select('article_id').eq('user_id',account.id).eq('article_id',id).maybeSingle();
  if(error)throw error;return Boolean(data);
 },
 async setArticleSaved(id,value){
  const q=client.from('esc_article_saves');
  const {error}=await (value?q.insert({article_id:id}):q.delete().eq('article_id',id).eq('user_id',account.id));
  if(error&&!(value&&error.code==='23505'))throw error;
 },
 async savedArticleIds(){
  const {data,error}=await client.from('esc_article_saves').select('article_id').eq('user_id',account.id).order('created_at',{ascending:false});
  if(error)throw error;return (data||[]).map(row=>row.article_id);
 },
 async articleComments(articleId){
  const result=await client.from('esc_article_comments')
   .select('id,user_id,body,created_at,esc_public_profiles!esc_article_comments_user_id_fkey(alias)')
   .eq('article_id',articleId).is('deleted_at',null)
   .order('created_at',{ascending:false}).order('id',{ascending:false}).limit(100);
  if(result.error)throw result.error;
  return result.data||[];
 },
 async addArticleComment(articleId,body){
  const {error}=await client.from('esc_article_comments').insert({article_id:articleId,body});
  if(error)throw error;
 },
 async literaryArticles(mine=false){if(!account)throw Error('Увійди через Google.');let q=client.from('esc_literary_articles').select('*').order('published_at',{ascending:false,nullsFirst:false}).order('updated_at',{ascending:false}).limit(100);if(mine)q=q.eq('author_id',account.id);else q=q.eq('status','published');let {data,error}=await q;if(error)throw error;let rows=data||[],ids=[...new Set(rows.map(x=>x.author_id))],profiles=ids.length?await client.from('esc_public_profiles').select('user_id,alias,name,photo').in('user_id',ids):{data:[],error:null};if(profiles.error)throw profiles.error;let byId=new Map((profiles.data||[]).map(x=>[x.user_id,x]));return rows.map(x=>({...x,author:byId.get(x.author_id)||null}))},
 async saveLiteraryArticle(article){if(!account)throw Error('Увійди через Google.');let row={author_id:account.id,category:article.category,title:article.title,excerpt:article.excerpt||'',body:article.body||'',cover:article.cover||null,literary_direction:article.literary_direction||'literary_blog',literary_genre:article.literary_genre||'other',status:article.status||'draft',published_at:article.status==='published'?(article.published_at||new Date().toISOString()):null,updated_at:new Date().toISOString()};if(article.id)row.id=article.id;let {data,error}=await client.from('esc_literary_articles').upsert(row).select('*').single();if(error)throw error;return data},
 async deleteLiteraryArticle(id){if(!account)throw Error('Увійди через Google.');let {error}=await client.from('esc_literary_articles').delete().eq('id',id).eq('author_id',account.id);if(error)throw error},
 async professionalOffers(role='all'){if(!account)throw Error('Увійди через Google.');let q=client.from('esc_professional_offers').select('*').eq('is_active',true).order('updated_at',{ascending:false}).limit(100);if(role!=='all')q=q.eq('role',role);let {data,error}=await q;if(error)throw error;let rows=data||[],ids=[...new Set(rows.map(x=>x.user_id))],profiles=ids.length?await client.from('esc_public_profiles').select('user_id,alias,name,photo,city,story').in('user_id',ids).eq('is_public',true):{data:[],error:null};if(profiles.error)throw profiles.error;let byId=new Map((profiles.data||[]).map(x=>[x.user_id,x]));return rows.filter(x=>byId.has(x.user_id)).map(x=>({...x,author:byId.get(x.user_id)}))},
 async myProfessionalOffer(){if(!account)throw Error('Увійди через Google.');let {data,error}=await client.from('esc_professional_offers').select('*').eq('user_id',account.id).maybeSingle();if(error)throw error;return data},
 async saveProfessionalOffer(offer){if(!account)throw Error('Увійди через Google.');let row={user_id:account.id,profession:offer.profession,role:offer.role||'other',specialties:(offer.specialties||[]).slice(0,20),offer:offer.offer||'',contact_url:offer.contact_url||'',is_active:!!offer.is_active,updated_at:new Date().toISOString()};let {error}=await client.from('esc_professional_offers').upsert(row);if(error)throw error},
 async referralState(){if(!account)throw Error('Увійди через Google.');let {data,error}=await client.rpc('esc_referral_my_code');if(error)throw error;return data},
 async applyReferralCode(code){if(!account)throw Error('Увійди через Google.');let {data,error}=await client.rpc('esc_referral_claim',{p_code:String(code||'').trim()});if(error)throw error;return data},
 async publishProfile(profile,referralCode=''){if(!account)throw Error('Увійди через Google.');if(String(referralCode||'').trim())await window.escapismSocial.applyReferralCode(referralCode);const row={user_id:account.id,alias:profile.alias||profile.name,name:profile.name,city:profile.city||'',story:profile.story||'',direction:profile.direction||'poetry',literary_directions:profile.literaryDirections||[],literary_genres:profile.literaryGenres||[],social:profile.social||'',photo:profile.photo||null,is_public:true};const {error}=await client.from('esc_public_profiles').upsert(row);if(error)throw error;await window.escapismSocial.saveCommunityPreferences(profile);void refreshPresence()},
 async sparkGiftState(recipient){if(!account)throw Error('Увійди через Google.');let {data,error}=await client.rpc('esc_spark_gift_state',{p_recipient:recipient});if(error)throw error;return data},
 async giftSparks(recipient,amount,request){if(!account)throw Error('Увійди через Google.');let {data,error}=await client.rpc('esc_spark_gift',{p_recipient:recipient,p_amount:amount,p_request:request});if(error)throw error;return data},
 async hideProfile(){if(!account)throw Error('Увійди через Google.');const {error}=await client.from('esc_public_profiles').update({is_public:false}).eq('user_id',account.id);if(error)throw error;void refreshPresence()},
 async saveCommunityPreferences(profile){if(!account)throw Error('Увійди через Google');let {error}=await client.from('esc_community_preferences').upsert({user_id:account.id,find_local:!!profile.findLocal,find_online:!!profile.findOnline});if(error)throw error},
 async managedLiteraryCommunities(){let {data,error}=await client.rpc('esc_managed_lit_groups');if(error)throw error;return (data||[]).map(x=>x.id)},
 async literaryCommunities(){let {data,error}=await retryTransientRead(()=>client.rpc('esc_lit_groups'));if(error)throw error;let rows=data||[];if(!rows.length)return rows;let extra=await retryTransientRead(()=>client.from('esc_literary_communities').select('id,community_type').in('id',rows.map(x=>x.id)));if(extra.error)throw extra.error;let types=new Map((extra.data||[]).map(x=>[x.id,x.community_type]));return rows.map(x=>({...x,community_type:types.get(x.id)||null}))},
 async literaryCommunity(id){let [group,extra]=await Promise.all([retryTransientRead(()=>client.rpc('esc_lit_group_detail_v2',{p_id:id}).maybeSingle()),retryTransientRead(()=>client.from('esc_literary_communities').select('community_type,social_url').eq('id',id).maybeSingle())]);if(group.error||extra.error)throw group.error||extra.error;if(!group.data)return group.data;return {...group.data,community_type:extra.data?.community_type||null,social_url:extra.data?.social_url||''}},
 async groupWallAccess(id){let {data,error}=await retryTransientRead(()=>client.rpc('esc_group_wall_access',{p_id:id}));if(error)throw error;return data},
 async setGroupWallPolicy(id,mode,moderators){let {error}=await client.rpc('esc_group_set_wall_policy',{p_id:id,p_mode:mode,p_moderators:moderators});if(error)throw error},
 async groupPostLikes(id){let {data,error}=await client.from('esc_group_post_likes').select('user_id').eq('post_id',id);if(error)throw error;return data||[]},
 async groupReactions(id){let [l,c,s]=await Promise.all([client.from('esc_group_post_likes').select('user_id').eq('post_id',id),client.from('esc_group_post_comments').select('id,user_id,body,created_at,reply_to_id,esc_public_profiles!esc_group_post_comments_user_id_fkey(alias,photo),deleted_at').eq('post_id',id).order('created_at'),client.from('esc_group_post_saves').select('user_id').eq('post_id',id)]);return {likes:l.data||[],comments:c.data||[],saved:!!s.data?.length,likesError:!!l.error,commentsError:!!c.error,savesError:!!s.error}},
 async groupReact(table,id,on){if(!['likes','saves'].includes(table))throw Error('invalid');let q=client.from('esc_group_post_'+table);let {error}=on?await q.insert({post_id:id,user_id:account.id}):await q.delete().eq('post_id',id).eq('user_id',account.id);if(error)throw error},
 async groupCommentLikes(ids){if(!ids.length)return [];let {data,error}=await client.from('esc_group_comment_likes').select('comment_id,user_id').in('comment_id',ids);if(error)throw error;return data||[]},
 async toggleGroupCommentLike(id,liked){let q=client.from('esc_group_comment_likes');let {error}=liked?await q.delete().eq('comment_id',id).eq('user_id',account.id):await q.insert({comment_id:id,user_id:account.id});if(error)throw error},
 async groupComment(id,body,replyTo=null){let {error}=await client.from('esc_group_post_comments').insert({post_id:id,user_id:account.id,body,reply_to_id:replyTo});if(error)throw error},
 async savedGroupPosts(){let a=await client.from('esc_group_post_saves').select('post_id').eq('user_id',account.id).order('created_at',{ascending:false}).limit(100);if(a.error)throw a.error;let ids=(a.data||[]).map(x=>x.post_id);if(!ids.length)return [];let p=await client.from('esc_lit_group_posts').select('id,community_id,author_id,body,image,attachment_path,attachment_name,attachment_mime,created_at,esc_public_profiles!esc_lit_group_posts_author_id_fkey(alias,photo)').in('id',ids);if(p.error)throw p.error;return ids.map(id=>(p.data||[]).find(x=>x.id===id)).filter(Boolean)},
 async literaryMembers(id){let {data,error}=await client.rpc('esc_lit_members_visible',{p_id:id});if(error)throw error;return data||[]},
 async eventInterest(id,isGroup,active,sourceEvent=false){if(!account)throw Error('Увійди через Google');if(sourceEvent){let q=client.from('esc_literary_event_saves');let {error}=active?await q.delete().eq('event_id',id).eq('user_id',account.id):await q.insert({event_id:id,user_id:account.id});if(error)throw error;return}let col=isGroup?'group_event_id':'public_event_id';if(active){let {error}=await client.from('esc_event_interests').delete().eq(col,id).eq('user_id',account.id);if(error)throw error}else{let {error}=await client.from('esc_event_interests').insert({[col]:id,user_id:account.id});if(error)throw error}},
 async eventInterested(id,isGroup){let {data,error}=await client.rpc('esc_event_interested',{p_id:id,p_group:isGroup});if(error)throw error;return data||[]},
 async literaryCommunityCandidates(id){let {data,error}=await client.rpc('esc_lit_group_candidates',{p_id:id});if(error)throw error;return data||[]},
 async deleteLiteraryCommunity(id){if(!account)throw Error('Увійди через Google');let {data,error}=await client.rpc('esc_delete_literary_group',{p_id:id});if(error)throw error;let paths=(data||[]).map(x=>x.path);if(paths.length){for(let i=0;i<paths.length;i+=100){let batch=paths.slice(i,i+100),removed=await client.storage.from('esc-community-files').remove(batch);if(removed.error)return {cleanupFailed:true};let done=await client.from('esc_group_file_cleanup').delete().eq('owner_id',account.id).in('path',batch);if(done.error)return {cleanupFailed:true}}}return {cleanupFailed:false}},
 async updateLiteraryCommunity(id,changes){if(!account)throw Error('Увійди через Google');let {error}=await client.from('esc_literary_communities').update(changes).eq('id',id).eq('owner_id',account.id);if(error)throw error},
 async literaryInvitations(id){let {data,error}=await client.from('esc_lit_invitations').select('id,invitee,status').eq('community_id',id);if(error)throw error;return data||[]},
 async sendLiteraryInvitation(id,user){let {error}=await client.rpc('esc_lit_invite',{p_community:id,p_invitee:user});if(error)throw error},
 async respondLiteraryInvitation(id,accept){let {error}=await client.rpc('esc_lit_invite_respond',{p_invite:id,p_accept:accept});if(error)throw error},
 async literaryInvitationNotices(){let {data,error}=await retryTransientRead(()=>client.rpc('esc_lit_invite_notices'));if(error)throw error;return (data||[]).map(x=>({...x,kind:'group_invitation'}))},
 async literaryFileUrl(path){let {data,error}=await client.storage.from('esc-community-files').createSignedUrl(path,3600);if(error)throw error;return data.signedUrl},
 async joinedGroupPosts(){let {data,error}=await client.rpc('esc_joined_group_feed');if(error)throw error;return data||[]},
 async publicEvents(){let [{data,error},{data:imported,error:importError}]=await Promise.all([client.rpc('esc_events_directory_v2'),client.rpc('esc_literary_event_directory')]);if(error)throw error;if(importError)console.warn('Curated literary events unavailable',importError);let saved=new Set();if(account){let s=await client.from('esc_literary_event_saves').select('event_id').eq('user_id',account.id);if(!s.error)saved=new Set((s.data||[]).map(x=>x.event_id))}return [...(data||[]),...(imported||[]).map(e=>({...e,source_event:true,source_url:e.event_url,organizer_id:null,interest_count:0,interested:saved.has(e.id)}))]},
 async createPublicEvent(title,details,location,starts_at,category){if(!account)throw Error('Увійди через Google');let {error}=await client.from('esc_public_events').insert({creator_id:account.id,title,details,location,starts_at,category});if(error)throw error},
 async editLiteraryPost(id,body){let {error}=await client.rpc('esc_group_post_edit',{p_id:id,p_body:body});if(error)throw error;window.escInvalidateCommunityFeed?.('groups');},
 async editEvent(e,title,details,location,starts,category){let {error}=await client.rpc('esc_event_edit',{p_id:e.id,p_group:!!e.group_id,p_title:title,p_details:details,p_location:location,p_starts:starts,p_category:category});if(error)throw error},
 async deleteEvent(e){let {error}=await client.rpc('esc_event_delete',{p_id:e.id,p_group:!!e.group_id});if(error)throw error},
 async deleteLiteraryPost(id,path){let {data,error}=await client.from('esc_lit_group_posts').delete().eq('id',id).select('id');if(error)throw error;if(!data?.length)throw Error('Допис не знайдено або немає доступу');window.escInvalidateCommunityFeed?.('groups');if(path){let cleanup=await client.storage.from('esc-community-files').remove([path]);if(cleanup.error)return {cleanupFailed:true}}return {cleanupFailed:false}},
 async publicFileUrl(path){let {data,error}=await client.storage.from('esc-post-files').createSignedUrl(path,3600);if(error)throw error;return data.signedUrl},
 async literaryCommunityPosts(id){let {data,error}=await client.from('esc_lit_group_posts').select('id,community_id,body,image,attachment_path,attachment_name,attachment_mime,attachment_size,author_id,posted_as_community,created_at,esc_public_profiles!esc_lit_group_posts_author_id_fkey(alias,photo),esc_literary_communities(name,photo)').eq('community_id',id).order('created_at',{ascending:false}).limit(100);if(error)throw error;return data||[]},
 async createLiteraryCommunityPost(id,body,image,file=null,mime=null,asCommunity=false){let path=null;if(file){path=account.id+'/'+id+'/'+crypto.randomUUID();let upload=await client.storage.from('esc-community-files').upload(path,file,{contentType:mime,upsert:false});if(upload.error)throw upload.error}let row={community_id:id,author_id:account.id,body,image:image||null,attachment_path:path,attachment_name:file?file.name.slice(0,160):null,attachment_mime:file?mime:null,attachment_size:file?file.size:null,posted_as_community:!!asCommunity};let {error}=await client.from('esc_lit_group_posts').insert(row);if(error){if(path)await client.storage.from('esc-community-files').remove([path]);throw error}window.escInvalidateCommunityFeed?.('groups');},
 async literaryCommunityEvents(id){let {data,error}=await client.from('esc_lit_group_events').select('id,title,details,starts_at').eq('community_id',id).order('starts_at',{ascending:true}).limit(100);if(error)throw error;return data||[]},
 async createLiteraryCommunityEvent(id,title,details,startsAt,location,category){let {error}=await client.from('esc_lit_group_events').insert({community_id:id,creator_id:account.id,title,details,starts_at:startsAt,location,category});if(error)throw error},
 async createLiteraryCommunity(group){if(!account)throw Error('Увійди через Google');let {error}=await client.from('esc_literary_communities').insert({...group,owner_id:account.id});if(error)throw error},
 async joinLiteraryCommunity(id,join){if(!account)throw Error('Увійди через Google');const userId=account.id;if(!join){let {error}=await client.from('esc_community_members').delete().eq('community_id',id).eq('user_id',userId);if(error)throw error;return}const membership=()=>client.from('esc_community_members').select('community_id').eq('community_id',id).eq('user_id',userId).maybeSingle();let {error}=await client.from('esc_community_members').insert({community_id:id,user_id:userId});if(!error)return;if(error.code==='23505'){let found=await membership();if(!found.error&&found.data)return}if(error.code==='PGRST001'||error.status===502||error.status===503||error.status===504){await new Promise(resolve=>setTimeout(resolve,250));let found=await membership();if(!found.error&&found.data)return;let retry=await client.from('esc_community_members').insert({community_id:id,user_id:userId});if(!retry.error)return;error=retry.error;if(error.code==='23505'){found=await membership();if(!found.error&&found.data)return}}throw error},
 async communityInterestNotices(){let {data,error}=await client.rpc('esc_lit_notices');if(error)throw error;return (data||[]).map(x=>({...x,kind:'community_interest',esc_public_profiles:{alias:x.alias}}))},
 async friendSuggestions(){if(!account)throw Error('Увійди через Google');let {data,error}=await client.rpc('esc_friend_suggestions');if(error)throw error;return data||[]},
 async recentAuthors(){if(!account)throw Error('Увійди через Google.');let {data,error}=await client.from('esc_public_profiles').select('user_id,alias,name,photo,created_at').eq('is_public',true).order('created_at',{ascending:false}).limit(5);if(error)throw error;return data||[]},
 async authors(term=''){if(!account)throw Error('Увійди через Google.');const fields='user_id,alias,name,city,story,direction,literary_directions,literary_genres,social,photo,created_at';if(!term){const {data,error}=await client.from('esc_public_profiles').select(fields).eq('is_public',true).order('created_at',{ascending:false}).limit(100);if(error)throw error;return data||[]}const pattern='%'+term.slice(0,80).replace(/[\\%_]/g,'\\$&')+'%';const query=field=>client.from('esc_public_profiles').select(fields).eq('is_public',true).ilike(field,pattern).order('created_at',{ascending:false}).limit(50);const [a,b]=await Promise.all([query('name'),query('alias')]);if(a.error||b.error)throw a.error||b.error;return [...new Map([...(a.data||[]),...(b.data||[])].map(x=>[x.user_id,x])).values()]},
 async allPublicAuthorsPage(term='',offset=0,pageSize=40){if(!account)throw Error('Увійди через Google.');const fields='user_id,alias,name,city,story,direction,literary_directions,literary_genres,social,photo,created_at';const safe=String(term||'').normalize('NFC').replace(/[’'ʼ]/g,' ').replace(/[^\p{L}\p{N}\s-]/gu,'').trim().slice(0,80);const pattern='%'+safe.replace(/[\\%_]/g,'\\$&')+'%';let q=client.from('esc_public_profiles').select(fields,{count:'exact'}).eq('is_public',true).order('created_at',{ascending:false});if(safe)q=q.or(`name.ilike.${pattern},alias.ilike.${pattern}`);const from=Math.max(0,Number(offset)||0),size=Math.min(60,Math.max(10,Number(pageSize)||40));const {data,error,count}=await q.range(from,from+size-1);if(error)throw error;return {rows:data||[],total:count||0,nextOffset:from+(data||[]).length,hasMore:from+(data||[]).length<(count||0)}},
 async readingPreferences(){if(!account)throw Error('Увійди через Google');let {data,error}=await client.from('esc_reading_preferences').select('interests').eq('user_id',account.id).maybeSingle();if(error)throw error;return data?{...data.interests,configured:true}:{directions:[],genres:[],configured:false}},
 async saveReadingPreferences(interests){if(!account)throw Error('Увійди через Google');let directions=[...new Set((interests?.directions||[]).filter(x=>typeof x==='string'))].slice(0,12),genres=[...new Set((interests?.genres||[]).filter(x=>typeof x==='string'))].slice(0,40);let {error}=await client.from('esc_reading_preferences').upsert({user_id:account.id,interests:{directions,genres},updated_at:new Date().toISOString()});if(error)throw error;return {directions,genres,configured:true}},
 async posts(userId){if(!account)throw Error('Увійди через Google.');let q=client.from('esc_public_posts').select('id,user_id,body,image,attachment_path,attachment_name,attachment_mime,attachment_size,created_at,feedback_preference,post_type,literary_direction,literary_genre,tags,esc_public_profiles!esc_public_posts_user_id_fkey(alias,photo,is_public,literary_directions,literary_genres)').order('created_at',{ascending:false}).limit(100);if(userId)q=q.eq('user_id',userId);const {data,error}=await q;if(error)throw error;if(userId)return data||[];const mine=await client.from('esc_public_posts').select('id,user_id,body,image,attachment_path,attachment_name,attachment_mime,attachment_size,created_at,feedback_preference,post_type,literary_direction,literary_genre,tags,esc_public_profiles!esc_public_posts_user_id_fkey(alias,photo,is_public,literary_directions,literary_genres)').eq('user_id',account.id).order('created_at',{ascending:false}).limit(30);if(mine.error)throw mine.error;return [...new Map([...(data||[]),...(mine.data||[])].map(p=>[p.id,p])).values()].sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at))},
 async mutedPostTags(){if(!account)throw Error('Увійди через Google.');let {data,error}=await client.from('esc_reader_muted_tags').select('tags').eq('user_id',account.id).maybeSingle();if(error)throw error;return data?.tags||[]},
 async saveMutedPostTags(tags){if(!account)throw Error('Увійди через Google.');let {error}=await client.from('esc_reader_muted_tags').upsert({user_id:account.id,tags,updated_at:new Date().toISOString()});if(error)throw error;return tags},
 async postById(id){if(!account)throw Error('Увійди через Google.');let {data,error}=await client.from('esc_public_posts').select('id,user_id,body,image,attachment_path,attachment_name,attachment_mime,attachment_size,created_at,feedback_preference,post_type,literary_direction,literary_genre,tags,esc_public_profiles!esc_public_posts_user_id_fkey(alias,photo,is_public,literary_directions,literary_genres)').eq('id',id).maybeSingle();if(error)throw error;return data},
 async publishPost(body,image,feedback='none',file=null,mime=null,postType='general',weeklyTopic=false,literaryDirection=null,literaryGenre=null,attempt,tags=[]){
  const user=account?.id;
  if(!user)throw Object.assign(new Error('Sign in required'),{stage:'auth'});
  const exists=async()=>{
   const {data,error}=await client.from('esc_public_posts').select('id').eq('id',attempt.id).eq('user_id',user).maybeSingle();
   if(error)throw Object.assign(new Error('Post confirmation failed'),{stage:'confirm',cause:error});
   return Boolean(data);
  };
  if(attempt.retried&&await exists())return;
  let path=null;
  if(file){
   if(attempt.file!==file){
    attempt.file=file;
    attempt.path=user+'/'+escPostUUID();
   }
   path=attempt.path;
   try{
    const {error}=await client.storage.from('esc-post-files').upload(path,file,{contentType:mime,upsert:false});
    // This path is unique to the selected file. A retry may follow a lost upload response.
    if(error&&String(error.statusCode||error.status)!=='409'&&error.error!=='Duplicate')throw error;
   }catch(cause){throw Object.assign(new Error('Post attachment upload failed'),{stage:'upload',cause});}
  }
  const payload={id:attempt.id,user_id:user,body,image:image||null,feedback_preference:feedback,post_type:postType,
   literary_direction:literaryDirection,literary_genre:literaryGenre,tags,attachment_path:path,attachment_name:file?file.name.slice(0,160):null,
   attachment_mime:file?mime:null,attachment_size:file?file.size:null,...(weeklyTopic?{weekly_topic:true}:{})};
  let failure;
  try{
   const {error}=await client.from('esc_public_posts').insert(payload);
   failure=error;
  }catch(error){failure=error;}
  if(failure){
   if(await exists().catch(()=>false))return;
   throw Object.assign(new Error('Post insert failed'),{stage:'insert',cause:failure});
  }
 },

 async editPost(id,body,feedback,type,tags=[]){if(!account)throw Error('Увійди через Google.');let {error}=await client.rpc('esc_post_edit_with_tags',{p_id:id,p_body:body,p_feedback:feedback,p_type:type,p_tags:tags});if(error)throw error;window.escInvalidateCommunityFeed?.('posts');},
 async deletePost(id,path=null){if(!account)throw Error('Увійди через Google.');const {data,error}=await client.from('esc_public_posts').delete().eq('id',id).eq('user_id',account.id).select('id');if(error)throw error;if(!data?.length)throw Error('Допис не знайдено або немає доступу');window.escInvalidateCommunityFeed?.('posts');if(path){let cleanup=await client.storage.from('esc-post-files').remove([path]);if(cleanup.error)return {cleanupFailed:true}}return {cleanupFailed:false}},
 async commentCounts(ids){if(!account||!ids.length)return [];let {data,error}=await client.rpc('esc_post_comment_counts',{p_ids:ids});if(error)throw error;return data||[]},
 async reactions(ids){if(!account||!ids.length)return {likes:[],saves:[]};let [l,s]=await Promise.all([client.from('esc_post_likes').select('post_id,user_id,created_at').in('post_id',ids).limit(5000),client.from('esc_post_saves').select('post_id').eq('user_id',account.id).in('post_id',ids)]);if(l.error||s.error)throw l.error||s.error;return {likes:l.data||[],saves:s.data||[]}},
 async poeticDiscoveryState(){if(!account)throw Error('Увійди через Google');let {data,error}=await client.rpc('esc_poetic_discovery_state');if(error)throw error;return data},
 async poeticDiscoveryNext(ids){let {data,error}=await client.rpc('esc_poetic_discovery_next',{p_candidates:ids});if(error)throw error;return data},
 async poeticAuthorStats(){let {data,error}=await client.rpc('esc_poetic_discovery_author_stats');if(error)throw error;return data},
 async poeticDiscoveryNotices(){let {data,error}=await client.rpc('esc_poetic_discovery_notices');if(error)throw error;return data||[]},
 async poeticDiscoveryChoose(id,liked){if(!account)throw Error('Увійди через Google');let {data,error}=await client.rpc('esc_poetic_discovery_choose',{p_post:id,p_like:liked});if(error)throw error;return data},
 async toggleLike(id,liked){if(!account)throw Error('Увійди через Google');let q=liked?client.from('esc_post_likes').delete().eq('post_id',id).eq('user_id',account.id):client.from('esc_post_likes').insert({post_id:id,user_id:account.id});let {error}=await q;if(error)throw error},
 async groupSaveCounts(ids){if(!ids.length)return [];let {data,error}=await client.rpc('esc_group_save_counts',{p_ids:ids});if(error)throw error;return data||[]},
 async postSaveCounts(ids){if(!ids.length)return [];let {data,error}=await client.rpc('esc_post_save_counts',{p_ids:ids});if(error)throw error;return data||[]},
 async toggleSave(id,saved){if(!account)throw Error('Увійди через Google');let q=saved?client.from('esc_post_saves').delete().eq('post_id',id).eq('user_id',account.id):client.from('esc_post_saves').insert({post_id:id,user_id:account.id});let {error}=await q;if(error)throw error},
 async savedPosts(){if(!account)throw Error('Увійди через Google');let s=await client.from('esc_post_saves').select('post_id').eq('user_id',account.id).order('created_at',{ascending:false}).limit(100);if(s.error)throw s.error;let ids=(s.data||[]).map(x=>x.post_id);if(!ids.length)return [];let p=await client.from('esc_public_posts').select('id,user_id,body,image,attachment_path,attachment_name,attachment_mime,attachment_size,created_at,feedback_preference,post_type,literary_direction,literary_genre,tags,esc_public_profiles!esc_public_posts_user_id_fkey(alias,photo,is_public,literary_directions,literary_genres)').in('id',ids);if(p.error)throw p.error;return ids.map(id=>(p.data||[]).find(x=>x.id===id)).filter(Boolean)},
 async feedback(id,targetId=null){if(!account)throw Error('Увійди через Google');const fields='id,body,user_id,created_at,esc_public_profiles!esc_post_feedback_user_id_fkey(alias),deleted_at,quote_text';let {data,error}=await client.from('esc_post_feedback').select(fields).eq('post_id',id).order('created_at',{ascending:true}).limit(100);if(error)throw error;let result=data||[];if(targetId&&!result.some(x=>x.id===targetId)){let extra=await client.from('esc_post_feedback').select(fields).eq('post_id',id).eq('id',targetId).maybeSingle();if(extra.error)throw extra.error;if(extra.data)result.push(extra.data)}return result},
 async addFeedback(id,body,quoteText=null){if(!account)throw Error('Увійди через Google');let {error}=await client.from('esc_post_feedback').insert({post_id:id,user_id:account.id,body,quote_text:quoteText});if(error)throw error},
 async feedbackDetails(ids){if(!account||!ids.length)return {replies:[],likes:[]};let [r,l]=await Promise.all([client.from('esc_feedback_replies').select('id,feedback_id,reply_to_id,user_id,body,created_at,esc_public_profiles!esc_feedback_replies_user_id_fkey(alias),deleted_at').in('feedback_id',ids).order('created_at',{ascending:true}).limit(1000),client.from('esc_feedback_likes').select('feedback_id,user_id').in('feedback_id',ids).limit(5000)]);if(r.error||l.error)throw r.error||l.error;return {replies:r.data||[],likes:l.data||[]}},
 async replyFeedback(id,body,replyTo=null){if(!account)throw Error('Увійди через Google');let {error}=await client.from('esc_feedback_replies').insert({feedback_id:id,user_id:account.id,body,reply_to_id:replyTo||null});if(error)throw error},
 async toggleFeedbackLike(id,liked){if(!account)throw Error('Увійди через Google');let q=liked?client.from('esc_feedback_likes').delete().eq('feedback_id',id).eq('user_id',account.id):client.from('esc_feedback_likes').insert({feedback_id:id,user_id:account.id});let {error}=await q;if(error)throw error},
 async publicPeople(ids){if(!account||!ids.length)return [];let {data,error}=await client.from('esc_public_profiles').select('user_id,alias,name,city,photo,direction,literary_directions,literary_genres,story,social,created_at').in('user_id',ids).eq('is_public',true);if(error)throw error;return data||[]},
 async friendCount(id){if(!account)throw Error('Увійди через Google');let {data,error}=await client.rpc('esc_public_friend_count',{author_id:id});if(error)throw error;return data},
 async friends(){if(!account)throw Error('Увійди через Google');let {data,error}=await client.from('esc_friendships').select('id,requester,addressee,status,created_at').or(`requester.eq.${account.id},addressee.eq.${account.id}`).order('created_at',{ascending:false}).limit(500);if(error)throw error;return data||[]},
 async requestFriend(id){if(!account)throw Error('Увійди через Google');if(typeof id!=='string'||!/^[0-9a-f-]{36}$/i.test(id)||id===account.id)throw Error('Не вдалося визначити автора');let rows=await this.friends(),existing=rows.find(row=>(row.requester===account.id&&row.addressee===id)||(row.addressee===account.id&&row.requester===id));if(existing?.status==='accepted'||existing?.status==='pending'&&existing.requester===account.id)return;if(existing?.status==='pending'&&existing.addressee===account.id)return await this.acceptFriend(existing.id);let {error}=await client.from('esc_friendships').insert({requester:account.id,addressee:id});if(error)throw error},
 async acceptFriend(id){if(!account)throw Error('Увійди через Google');let {error}=await client.from('esc_friendships').update({status:'accepted'}).eq('id',id).eq('addressee',account.id).eq('status','pending');if(error)throw error},
 async removeFriend(id){if(!account)throw Error('Увійди через Google');let {error}=await client.from('esc_friendships').delete().eq('id',id);if(error)throw error},
 async achievements(){if(!account)throw Error('Увійди через Google');let {data,error}=await client.rpc('esc_my_achievements');if(error)throw error;return data},
 async auctionView(){let {data,error}=await client.rpc('esc_author_auction_view');if(error)throw error;return data},
 async auctionBid(amount,request){let {data,error}=await client.rpc('esc_author_auction_bid',{p_amount:amount,p_request:request});if(error)throw error;return data},
 async auctionWinner(){let {data,error}=await client.rpc('esc_author_auction_winner');if(error)throw error;return data},
 async premiumOnlineState(){let {data,error}=await client.rpc('esc_premium_online_state');if(error)throw error;return data},
 async setPremiumOnlineHidden(hidden){let {data,error}=await client.rpc('esc_premium_set_online_hidden',{p_hidden:hidden});if(error)throw error;await refreshPresence();if(presenceChannel&&account?.id)void presenceChannel.send({type:'broadcast',event:'premium-privacy',payload:{user_id:account.id}});return data},
 async premiumState(){let {data,error}=await client.rpc('esc_premium_state');if(error)throw error;return data},
 async premiumBuy(request,days=30,price=1000){let {data,error}=await client.rpc('esc_premium_buy',{p_order:request,p_days:days,p_price:price});if(error)throw error;return data},
 async duelCreditState(){let {data,error}=await client.rpc('esc_duel_vote_credit_state');if(error)throw error;return data},
 async duelCreditBuy(request){let {data,error}=await client.rpc('esc_duel_vote_credit_buy',{p_request:request});if(error)throw error;return data},
 async duelCreditUse(duel,choice,request){let {data,error}=await client.rpc('esc_duel_vote_credit_use',{p_duel:duel,p_choice:choice,p_request:request});if(error)throw error;return data},
 async promotionState(){let {data,error}=await client.rpc('esc_promotion_state');if(error)throw error;return data},
 async promotionBuy(request,hours=6){let {data,error}=await client.rpc('esc_promotion_credit_buy_v2',{p_request:request,p_hours:hours});if(error)throw error;return data},
 async promotionUse(id,request){let {data,error}=await client.rpc('esc_promotion_credit_use',{p_post:id,p_request:request});if(error)throw error;return data},
 async promotionCurrent(){let {data,error}=await client.rpc('esc_promotion_current');if(error)throw error;return data},
 async badgeShop(){let {data,error}=await client.rpc('esc_badge_shop_state');if(error)throw error;return data},
 async badgeBuy(id){let {data,error}=await client.rpc('esc_badge_buy',{p_badge:id});if(error)throw error;return data},
 async badgeBuyRandom(request,category){let {data,error}=await client.rpc('esc_badge_buy_random',{p_request:request,p_category:category});if(error)throw error;return data},
 async sparkRouletteSpin(request){let {data,error}=await client.rpc('esc_spark_roulette_spin',{p_request:request});if(error)throw error;return data},
 async sparkRouletteHistory(limit=30){let {data,error}=await client.rpc('esc_spark_roulette_history',{p_limit:limit});if(error)throw error;return data||[]},
 async badgeSelect(id){let {data,error}=await client.rpc('esc_badge_select',{p_badge:id});if(error)throw error;return data},
 async profileBadges(ids){if(!ids.length)return [];let [badges,premium]=await Promise.all([client.rpc('esc_badges_for_profiles',{p_users:ids}),client.rpc('esc_premium_profiles',{p_users:ids})]);if(badges.error)throw badges.error;let rows=new Map((badges.data||[]).map(x=>[x.user_id,{...x}]));if(!premium.error)for(let p of premium.data||[]){let row=rows.get(p.user_id)||{user_id:p.user_id,badge_id:null};row.premium_until=p.active_until;rows.set(p.user_id,row)}return [...rows.values()]},
 async authorWeekBadges(ids){if(!ids.length)return [];let {data,error}=await client.rpc('esc_weekly_author_badges',{p_users:ids});if(error)throw error;return data||[]},
 async typingSet(kind,id,active){if(!account)return;let {error}=await client.rpc('esc_typing_set',{p_kind:kind,p_id:id,p_active:active});if(error)throw error},
 async typingList(kind,id){if(!account)return [];let {data,error}=await client.rpc('esc_typing_list',{p_kind:kind,p_id:id});if(error)throw error;return data||[]},
 async groupChats(){if(!account)throw Error('Увійди через Google');let {data,error}=await client.rpc('esc_group_chat_list_v2');if(error)throw error;return data||[]},
 async createGroupChat(title,users){if(!account)throw Error('Увійди через Google');let {data,error}=await client.rpc('esc_create_group_chat',{p_title:title,p_users:users});if(error)throw error;return data},
 async myMessageColor(){let {data,error}=await client.rpc('esc_my_message_color');if(error)throw error;return data},
 async setMessageColor(color){let {error}=await client.rpc('esc_set_message_color',{p_color:color});if(error)throw error},
 async chatMessageColors(kind,id){let {data,error}=await client.rpc('esc_chat_message_colors',{p_kind:kind,p_chat:id});if(error)throw error;return data||[]},
 async messageLikes(kind,id){let {data,error}=await client.rpc('esc_message_likes',{p_kind:kind,p_chat:id});if(error)throw error;return data||[]},
 async setMessageLike(kind,id,message,like){let {error}=await client.rpc('esc_message_like_set',{p_kind:kind,p_chat:id,p_message:message,p_like:like});if(error)throw error},
 async groupChatHistory(id,before=null){if(!account)throw Error('Увійди через Google');let {data,error}=await client.rpc('esc_group_chat_history_v3',{p_chat:id,p_before:before});if(error)throw error;return data||[]},
 async groupChatAddMembers(id,users){let {data,error}=await client.rpc('esc_group_chat_add_members',{p_chat:id,p_users:users});if(error)throw error;return data},
 async groupChatPeople(id){if(!account)throw Error('Увійди через Google');let {data,error}=await client.rpc('esc_group_chat_people_v2',{p_chat:id});if(error)throw error;return data||[]},
 async groupChatSend(id,body,file=null,mime=null,reply=null){if(!account)throw Error('Увійди через Google');let path=null;if(file){path=account.id+'/'+id+'/'+crypto.randomUUID();let {error}=await client.storage.from('esc-group-chat-files').upload(path,file,{contentType:mime,upsert:false});if(error)throw error}let {data,error}=await client.rpc('esc_group_chat_send_v3',{p_chat:id,p_body:body,p_path:path,p_name:file?file.name.slice(0,160):null,p_mime:file?mime:null,p_size:file?file.size:null,p_reply:reply});if(error)throw error;return data},
 async groupChatFileUrl(path){let {data,error}=await client.storage.from('esc-group-chat-files').createSignedUrl(path,300);if(error)throw error;return data.signedUrl},
 async groupChatCover(id,file){if(!account)throw Error('Увійди через Google');let path=account.id+'/'+id+'/'+crypto.randomUUID();let {error}=await client.storage.from('esc-group-chat-files').upload(path,file,{contentType:file.type,upsert:false});if(error)throw error;let result=await client.rpc('esc_group_chat_cover',{p_chat:id,p_path:path});if(result.error)throw result.error;return path},
 async groupChatThreadPin(id,pin){let {error}=await client.rpc('esc_group_chat_thread_pin',{p_chat:id,p_pin:pin});if(error)throw error},
 async groupChatPins(id){let {data,error}=await client.rpc('esc_group_chat_pins_list',{p_chat:id});if(error)throw error;return data||[]},
 async groupChatPinMessage(id,message,pin,shared){let {error}=await client.rpc('esc_group_chat_pin_message',{p_chat:id,p_message:message,p_pin:pin,p_shared:shared});if(error)throw error},
 async groupChatRead(id){if(!account)throw Error('Увійди через Google');let {error}=await client.rpc('esc_group_chat_read',{p_chat:id});if(error)throw error},
 async groupChatLeave(id){if(!account)throw Error('Увійди через Google');let {error}=await client.rpc('esc_group_chat_leave',{p_chat:id});if(error)throw error},
 async conversationSettings(){if(!account)throw Error('Увійди через Google');let {data,error}=await client.rpc('esc_conversations_settings');if(error)throw error;return data||[]},
 async conversationAction(peer,action,message=null){if(!account)throw Error('Увійди через Google');let {error}=await client.rpc('esc_conversation_action',{p_peer:peer,p_action:action,p_message:message});if(error)throw error},
 async messages(){if(!account)throw Error('Увійди через Google');let {data,error}=await client.rpc('esc_visible_messages',{p_limit:500});if(error)throw error;return data||[]},
 async conversationMessages(id,before=null){if(!account)throw Error('Увійди через Google');let {data,error}=await client.rpc('esc_visible_messages',{p_peer:id,p_before:before,p_limit:50});if(error)throw error;return data||[]},
 async messageFileUrl(path){let {data,error}=await client.storage.from('esc-message-files').createSignedUrl(path,3600);if(error)throw error;return data.signedUrl},
 async pinnedMessages(peer){if(!account)throw Error('Увійди через Google');let {data,error}=await client.rpc('esc_list_pinned_messages_v2',{p_peer:peer});if(error)throw error;return data||[]},
 async setPinnedMessage(peer,id,pin,shared=false){if(!account)throw Error('Увійди через Google');let {error}=await client.rpc('esc_set_pinned_message_v2',{p_peer:peer,p_message:id,p_pin:pin,p_shared:shared});if(error)throw error},
 async pinnedMessage(id){if(!account)throw Error('Увійди через Google');let {data,error}=await client.from('esc_direct_messages').select('id,sender,recipient,body,created_at,attachment_name,attachment_mime').eq('id',id).maybeSingle();if(error)throw error;return data},
 async sendMessage(id,body,file=null,mime=null,reply=null){if(!account)throw Error('Увійди через Google');let path=null;if(file){path=account.id+'/'+id+'/'+crypto.randomUUID();let result=await client.storage.from('esc-message-files').upload(path,file,{contentType:mime,upsert:false});if(result.error)throw result.error}let row={sender:account.id,recipient:id,body,reply_to_id:reply};if(file)Object.assign(row,{attachment_path:path,attachment_name:file.name.slice(0,160),attachment_mime:mime,attachment_size:file.size});let {error}=await client.from('esc_direct_messages').insert(row);if(error){if(path)await client.storage.from('esc-message-files').remove([path]);throw error}},
 async markMessagesRead(sender){if(!account)throw Error('Увійди через Google');let {error}=await client.from('esc_direct_messages').update({read_at:new Date().toISOString()}).eq('recipient',account.id).eq('sender',sender).is('read_at',null);if(error)throw error},
 async milestoneGiftNotices(){
  if(!account)return [];
  const {data,error}=await client.rpc('esc_community_200_gift_notice');
  if(error)throw error;
  return (data||[]).map(row=>({...row,kind:'milestone_gift'}));
 },
 async notifications(){if(!account)throw Error('Увійди через Google');let mine=await client.from('esc_public_posts').select('id,body').eq('user_id',account.id).limit(100);if(mine.error)throw mine.error;let posts=mine.data||[],ids=posts.map(p=>p.id);if(!ids.length)return [];let [likes,feedback,poetic]=await Promise.all([client.from('esc_post_likes').select('post_id,user_id,created_at,esc_public_profiles(alias)').in('post_id',ids).neq('user_id',account.id).order('created_at',{ascending:false}).limit(100),client.from('esc_post_feedback').select('id,post_id,user_id,body,created_at,esc_public_profiles!esc_post_feedback_user_id_fkey(alias),deleted_at').in('post_id',ids).neq('user_id',account.id).order('created_at',{ascending:false}).limit(100),this.poeticDiscoveryNotices().catch(()=>[])]);if(likes.error||feedback.error)throw likes.error||feedback.error;return [...(likes.data||[]).map(x=>({...x,kind:'like'})),...(feedback.data||[]).map(x=>({...x,kind:'feedback'})),...poetic].map(x=>({...x,post:posts.find(p=>p.id===x.post_id)})).sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at))},
 async contests(){let {data,error}=await client.rpc('esc_contest_list');if(error)throw error;return data||[]},
 async contestFeedNews(ids=[]){let list=[...new Set((ids||[]).filter(Boolean))].slice(0,40);if(!list.length)return [];let {data,error}=await client.from('esc_contest_news').select('id,contest_id,body,created_at').in('contest_id',list).order('created_at',{ascending:false}).limit(40);if(error)throw error;return data||[]},
 async menuSummary(){if(!account)throw Error('Увійди через Google');let {data,error}=await client.rpc('esc_menu_summary');if(error)throw error;if(!data)throw Error('Лічильники недоступні');return data},
 async searchContests(filters={}){let {data,error}=await client.rpc('esc_contest_search_v3',{p_min_fee:filters.minFee??null,p_max_fee:filters.maxFee??null,p_min_prize:filters.minPrize??null,p_max_prize:filters.maxPrize??null,p_rounds:filters.rounds??null,p_order:filters.order||'newest',p_mine:!!filters.mine,p_currency:filters.currency||null});if(error)throw error;return data||[]},
 async contestDetails(id){if(!account)throw Error('Увійди через Google');let [c,count,mine]=await Promise.all([client.from('esc_community_contests').select('*').eq('id',id).maybeSingle(),client.from('esc_contest_entries').select('user_id',{count:'exact',head:true}).eq('contest_id',id),client.from('esc_contest_entries').select('user_id').eq('contest_id',id).eq('user_id',account.id).maybeSingle()]);if(c.error||count.error||mine.error)throw c.error||count.error||mine.error;return c.data?{...c.data,entry_count:count.count||0,joined:!!mine.data}:null},
 async myJudgeContests(){if(!account)throw Error('Увійди через Google');let j=await client.from('esc_contest_judges').select('contest_id').eq('judge_id',account.id);if(j.error)throw j.error;let ids=(j.data||[]).map(x=>x.contest_id);if(!ids.length)return [];let c=await client.from('esc_community_contests').select('id,title,workflow_stage,created_at,judge_deadline_at,judge_deadlines_at,rounds').in('id',ids).order('created_at',{ascending:false});if(c.error)throw c.error;return c.data||[]},
 async deleteContest(id){if(!account)throw Error('Увійди через Google.');let files=await client.from('esc_contest_news').select('attachment_path').eq('contest_id',id);if(files.error)throw files.error;let {error}=await client.rpc('esc_contest_delete',{p_id:id});if(error)throw error;let paths=(files.data||[]).map(x=>x.attachment_path).filter(Boolean);if(paths.length){let cleanup=await client.storage.from('esc-contest-news-files').remove(paths);if(cleanup.error)return {cleanupFailed:true}}return {cleanupFailed:false}},
 async contestParticipants(id){let {data,error}=await client.rpc('esc_contest_participants',{p_contest:id});if(error)throw error;return data||[]},
 async contestEntryNotices(){let {data,error}=await client.rpc('esc_contest_entry_notices');if(error)throw error;return (data||[]).map(x=>({...x,kind:'contest_entry',esc_public_profiles:{alias:x.alias}}))},
 async createContest(c){let {error}=await client.rpc('esc_create_contest_v4',{p_title:c.title,p_conditions:c.conditions,p_topic:c.topic,p_fee:c.fee,p_prize:c.prize,p_capacity:c.capacity,p_rounds:c.rounds,p_image:c.image,p_join:!!c.organizerParticipates,p_venue:c.venue,p_currency:c.currency,p_format:c.format,p_topics:c.topics,p_submission_deadline:c.submissionDeadline,p_judge_deadlines:c.judgeDeadlines});if(error)throw error},
 async contestKnockoutData(id){
  const [rounds,matches,hasFund]=await Promise.all([
   discussionResult(client.from('esc_knockout_rounds').select('round_no,topic,deadline').eq('contest_id',id).order('round_no')),
   discussionResult(client.from('esc_knockout_matches').select('round_no,slot,left_id,right_id,winner_id').eq('contest_id',id).order('round_no').order('slot')),
   discussionResult(client.rpc('esc_contest_knockout_has_fund',{p_id:id}))
  ]);
  return {rounds,matches,hasFund};
 },
 async contestKnockoutNotices(){
  return discussionResult(client.from('esc_knockout_notices').select('contest_id,contest_title,opponent,topic,deadline,created_at').order('created_at',{ascending:false}).limit(50));
 },
 async contestWorkflowData(id){const resolved=await client.rpc('esc_contest_knockout_resolve_expired',{p_id:id});if(resolved.error)throw resolved.error;let [n,j,s,p,leaderboard,invites,pairs]=await Promise.all([client.from('esc_contest_news').select('*').eq('contest_id',id).order('created_at',{ascending:false}),client.from('esc_contest_judges').select('*').eq('contest_id',id).order('created_at'),client.from('esc_contest_submissions').select('*').eq('contest_id',id).order('updated_at'),client.rpc('esc_contest_public_works_v2',{p_id:id}),client.rpc('esc_contest_public_results',{p_id:id}),client.from('esc_contest_judge_invites').select('id,invitee,status,created_at').eq('contest_id',id).eq('status','pending'),client.rpc('esc_contest_public_pair_numbers',{p_id:id})]);if(n.error||j.error||s.error||p.error||leaderboard.error||invites.error||pairs.error)throw n.error||j.error||s.error||p.error||leaderboard.error||invites.error||pairs.error;let ids=(s.data||[]).map(x=>x.id),v={data:[]},r={data:[]};if(ids.length){[v,r]=await Promise.all([client.from('esc_contest_scorecards').select('*').in('submission_id',ids),client.from('esc_contest_results').select('*').in('submission_id',ids)]);if(v.error||r.error)throw v.error||r.error}return {news:n.data||[],judges:j.data||[],submissions:s.data||[],scores:v.data||[],results:r.data||[],publicWorks:(p.data||[]).map(w=>({...w,pair_no:(pairs.data||[]).find(x=>x.submission_id===w.id)?.pair_no??null})),leaderboard:leaderboard.data||[],judgeInvites:invites.data||[]}},
 async contestCustomCall(name,args){let {error}=await client.rpc('esc_contest_'+name,args);if(error)throw error},
 async contestJudgeNotices(){let {data,error}=await client.rpc('esc_contest_judge_invite_notices');if(error)throw error;return (data||[]).map(x=>({...x,kind:'judge_invitation'}))},
 async contestJudgeRespond(id,accept){let {error}=await client.rpc('esc_contest_judge_respond',{p_invite:id,p_accept:accept});if(error)throw error},
 async contestNewsPublish(id,body,image,file,mime){let path=null;if(file){path=account.id+'/'+id+'/'+crypto.randomUUID();let up=await client.storage.from('esc-contest-news-files').upload(path,file,{contentType:mime,upsert:false});if(up.error)throw up.error}let {error}=await client.rpc('esc_contest_news_with_file',{p_id:id,p_body:body,p_image:image,p_path:path,p_name:file?file.name.slice(0,160):null,p_mime:file?mime:null,p_size:file?file.size:null});if(error){if(path)await client.storage.from('esc-contest-news-files').remove([path]);throw error}},
 async contestNewsEdit(id,body){let {error}=await client.rpc('esc_contest_news_edit',{p_news:id,p_body:body});if(error)throw error},
 async contestNewsDelete(id){let {data,error}=await client.rpc('esc_contest_news_delete',{p_news:id});if(error)throw error;if(data){let result=await client.storage.from('esc-contest-news-files').remove([data]);if(result.error)return {cleanupFailed:true}}return {cleanupFailed:false}},
 async contestNewsFileUrl(path){let {data,error}=await client.storage.from('esc-contest-news-files').createSignedUrl(path,3600);if(error)throw error;return data.signedUrl},
 async contestWorkflowCall(name,args){let {error}=await client.rpc('esc_contest_workflow_'+name,args);if(error)throw error},
 async contestTopic(id,topic){let {error}=await client.from('esc_community_contests').update({topic}).eq('id',id).eq('owner_id',account.id);if(error)throw error},
 async contestJoin(id,join){let {error}=await client.rpc('esc_contest_join',{p_contest:id,p_join:join});if(error)throw error},
 async contestDuels(){let {data,error}=await client.rpc('esc_contest_duels_list');if(error)throw error;return data||[]},
 async contestDuelVote(group,submission){let {error}=await client.rpc('esc_contest_duel_vote',{p_group:group,p_submission:submission});if(error)throw error},
 async duels(){let settled=await client.rpc('esc_duel_settle_wagers');if(settled.error)throw settled.error;let {data,error}=await retryTransientRead(()=>client.rpc('esc_duels_list'));if(error)throw error;return data||[]},
 async duelArchive(){let settled=await client.rpc('esc_duel_settle_wagers');if(settled.error)throw settled.error;let {data,error}=await retryTransientRead(()=>client.rpc('esc_duel_archive_list'));if(error)throw error;return data||[]},
 async feedDuels(){let {data,error}=await retryTransientRead(()=>client.rpc('esc_duels_list'));if(error)throw error;return data||[]},
 async openDuelCalls(){let {data,error}=await client.rpc('esc_duel_open_list');if(error)throw error;return data||[]},
 async createOpenDuel(topic,text,stake){let {data,error}=await client.rpc('esc_duel_open_create',{p_topic:topic,p_text:text,p_stake:stake});if(error)throw error;return data},
 async joinOpenDuel(call,text){let {data,error}=await client.rpc('esc_duel_open_join',{p_call:call,p_text:text});if(error)throw error;return data},
 async cancelOpenDuel(call){let {error}=await client.rpc('esc_duel_open_cancel',{p_call:call});if(error)throw error},
 async duelWagers(){let {data,error}=await client.rpc('esc_duel_wagers');if(error)throw error;return data||[]},
 async weeklyDuelPrompts(){let {data,error}=await client.rpc('esc_weekly_duel_prompts');if(error)throw error;return data||[]},
 async joinWeeklyDuel(prompt,poem){let {data,error}=await client.rpc('esc_weekly_duel_join',{p_prompt:prompt,p_poem:poem});if(error)throw error;return data},
 async duelChallenge(id,topic,text){let {error}=await client.rpc('esc_duel_challenge',{p_opponent:id,p_topic:topic,p_text:text});if(error)throw error},
 async duelRespond(id,accept,text=null){let {error}=await client.rpc('esc_duel_respond',{p_duel:id,p_accept:accept,p_text:text});if(error)throw error},
 async duelVote(id,choice){let {error}=await client.rpc('esc_duel_vote',{p_duel:id,p_choice:choice});if(error)throw error},
 async duelRanking(period){let {data,error}=await client.rpc('esc_duel_ranking',{p_period:period});if(error)throw error;return data||[]},
 async duelTotalCount(period){let {data,error}=await client.rpc('esc_duel_total_count',{p_period:period});if(error)throw error;return Number(data)||0},
 myId(){return account?.id||null}
};

// Присутність доступна лише для опублікованих анкет і не містить особистих текстів.
let presenceChannel=null,presenceReady=false,presenceEpoch=0,presenceVisible=false,presenceExpiryTimer=0,presenceTask=Promise.resolve();
window.escapismOnline={ready:false,ids:new Set()};
function notifyPresence(ready,ids=new Set()){window.escapismOnline={ready,ids};window.dispatchEvent(new Event('escapism-presence'))}
function stopPresence(){presenceEpoch++;presenceReady=false;presenceVisible=false;clearTimeout(presenceExpiryTimer);let previous=presenceChannel;presenceChannel=null;notifyPresence(false);if(previous)void client.removeChannel(previous)}
function refreshPresence(){let ch=presenceChannel,id=account?.id,epoch=presenceEpoch;if(!ch||!id||!presenceReady)return Promise.resolve();presenceTask=presenceTask.catch(()=>{}).then(async()=>{if(epoch!==presenceEpoch||ch!==presenceChannel)return;if(document.visibilityState!=='visible'){presenceVisible=false;await ch.untrack();return}try{let [profile,privacy]=await Promise.all([client.from('esc_public_profiles').select('is_public').eq('user_id',id).maybeSingle(),client.rpc('esc_premium_online_state')]);if(profile.error||privacy.error)throw profile.error||privacy.error;if(epoch!==presenceEpoch||ch!==presenceChannel)return;clearTimeout(presenceExpiryTimer);let until=Date.parse(privacy.data?.active_until);if(privacy.data?.hidden&&until>Date.now())presenceExpiryTimer=setTimeout(()=>void refreshPresence(),Math.min(2147483000,Math.max(1,until-Date.now()+1000)));if(profile.data?.is_public&&!privacy.data?.hidden&&document.visibilityState==='visible'){await ch.track({user_id:id});presenceVisible=true}else{presenceVisible=false;await ch.untrack()}}catch{presenceVisible=false;await ch.untrack()}});return presenceTask}
function startPresence(id){let epoch=++presenceEpoch;let ch=client.channel('escapism-online-v1');presenceChannel=ch;ch.on('broadcast',{event:'premium-privacy'},event=>{if(event?.payload?.user_id===account?.id)void refreshPresence()}).on('presence',{event:'sync'},()=>{if(epoch!==presenceEpoch)return;let ids=new Set(Object.values(ch.presenceState()).flat().map(p=>p.user_id).filter(Boolean));notifyPresence(true,ids)}).subscribe(status=>{if(epoch!==presenceEpoch)return;if(status==='SUBSCRIBED'){presenceReady=true;void refreshPresence()}else if(['CLOSED','CHANNEL_ERROR','TIMED_OUT'].includes(status)){presenceReady=false;notifyPresence(false)}})}
document.addEventListener('visibilitychange',()=>{void refreshPresence();if(account&&document.visibilityState==='visible')void client.rpc('esc_record_activity_day').then(()=>{})});

window.dispatchEvent(new Event('escapism-public-api-ready'));
