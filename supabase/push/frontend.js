/* Device-specific Web Push settings. */
const pushCategories=[['messages','Особисті повідомлення'],['friends','Запрошення та нові друзі'],['reactions','Вподобання та коментарі'],['contests','Учасники конкурсів'],['invitations','Запрошення до спільнот і суддівства'],['weekly','Нова тема тижня']];
const pushReady=('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)?navigator.serviceWorker.register('/push-sw.js'):Promise.reject(new Error('unsupported'));
pushReady.catch(()=>{});
function pushKey(value){const bytes=atob(value.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-value.length%4)%4));return Uint8Array.from(bytes,c=>c.charCodeAt(0))}
async function renderPushSettings(box,api){
 const wrap=document.createElement('section');wrap.className='install-steps';wrap.innerHTML='<h3>Сповіщення на телефоні</h3><p>Обери, про що хочеш дізнаватися. Ім’я автора й початок особистого повідомлення можуть відображатися на екрані блокування.</p><div data-push-options></div><button type="button" class="primary" data-push-enable disabled>Увімкнути на цьому пристрої</button><button type="button" class="secondary" data-push-disable disabled>Вимкнути на цьому пристрої</button><p role="status" data-push-status></p>';box.appendChild(wrap);
 const status=wrap.querySelector('[data-push-status]'),enable=wrap.querySelector('[data-push-enable]'),disable=wrap.querySelector('[data-push-disable]');
 try{
  if(!('serviceWorker' in navigator)||!('PushManager' in window)||!('Notification' in window))throw Error('unsupported');
  await pushReady; let reg=await navigator.serviceWorker.ready, [prefs,publicKey]=await Promise.all([api.pushPreferences(),api.pushPublicKey()]);
  if(!publicKey)throw Error('not-ready');
  if(!wrap.isConnected)return;
  let current=await reg.pushManager.getSubscription();
  enable.disabled=false;disable.disabled=false;
  const owner=localStorage.getItem('escapism-push-owner');
  status.textContent=current&&owner===api.myId()?'На цьому пристрої сповіщення увімкнено.':'На цьому пристрої сповіщення ще не ввімкнено.';
  wrap.querySelector('[data-push-options]').innerHTML=pushCategories.map(([key,label])=>`<label class="push-option"><input type="checkbox" data-push-kind="${key}" ${prefs[key]?'checked':''}> ${label}</label>`).join('');
  wrap.querySelectorAll('[data-push-kind]').forEach(input=>input.onchange=async()=>{input.disabled=true;try{await api.setPushPreferences({[input.dataset.pushKind]:input.checked});status.textContent='Налаштування збережено.'}catch{input.checked=!input.checked;status.textContent='Не вдалося зберегти налаштування.'}finally{input.disabled=false}});
  enable.onclick=async()=>{enable.disabled=true;let subscription=current;try{
   // Safari requires subscribe() itself to be invoked directly by the user's tap.
   if(!subscription)subscription=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:pushKey(publicKey)});
   current=subscription;let json=subscription.toJSON();
   try{await api.registerPush(json)}catch(error){console.warn('Push registration failed:',error?.code||error?.name||'unknown');throw Error('registration')}
   localStorage.setItem('escapism-push-owner',api.myId());status.textContent='Сповіщення на цьому пристрої увімкнено.'
  }catch(error){
   if(typeof Notification!=='undefined'&&Notification.permission==='denied')status.textContent='Сповіщення заборонено. Увімкни їх у налаштуваннях iPhone для Escapism.';
   else if(error.message==='registration')status.textContent='Телефон дозволив сповіщення, але не вдалося зберегти підключення. Перевір інтернет і спробуй ще раз.';
   else if(error.name==='NotAllowedError')status.textContent='Дозволь сповіщення у запиті телефона або в його налаштуваннях.';
   else status.textContent='Не вдалося підключити сповіщення на телефоні. Закрий і знову відкрий додаток та спробуй ще раз.';
  }finally{enable.disabled=false}};
  disable.onclick=async()=>{disable.disabled=true;try{let subscription=await reg.pushManager.getSubscription();if(subscription){await api.unregisterPush(subscription.endpoint);await subscription.unsubscribe();current=null}localStorage.removeItem('escapism-push-owner');status.textContent='Сповіщення на цьому пристрої вимкнено.'}catch{status.textContent='Не вдалося вимкнути сповіщення. Спробуй ще раз.'}finally{disable.disabled=false}};
 }catch(error){status.textContent=error.message==='not-ready'?'Сповіщення ще налаштовуються. Спробуй за хвилину.':'На iPhone відкрий додаток із початкового екрана (iOS 16.4 або новіша). На Android скористайся Chrome.';enable.hidden=true;disable.hidden=true}
}

window.escapismDisablePush=async function(api){
 if(localStorage.getItem('escapism-push-owner')!==api.myId())return;
 let reg=await pushReady,sub=await reg.pushManager.getSubscription();
 if(sub){await api.unregisterPush(sub.endpoint);await sub.unsubscribe()}
 localStorage.removeItem('escapism-push-owner');
};
