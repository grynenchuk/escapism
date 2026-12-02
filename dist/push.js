/* Device-specific Web Push settings and onboarding. */
const pushCategories=[['messages','Особисті повідомлення'],['friends','Запрошення та нові друзі'],['reactions','Вподобання та коментарі'],['contests','Учасники конкурсів'],['invitations','Запрошення до спільнот і суддівства'],['weekly','Нова тема тижня']];
let pushWorker, pushChanging=false;

function pushPlatform(){
 const ios=/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
 const android=/Android/i.test(navigator.userAgent);
 const standalone=navigator.standalone===true||window.matchMedia('(display-mode: standalone)').matches;
 return {ios,android,needsInstall:ios&&!standalone,supported:'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window};
}

function pushRegistration(){
 if(!pushWorker){
  pushWorker=navigator.serviceWorker.register('/push-sw.js')
   .then(()=>navigator.serviceWorker.ready)
   .catch(error=>{pushWorker=null;throw error});
 }
 return pushWorker;
}

function pushKey(value){
 const bytes=atob(value.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-value.length%4)%4));
 return Uint8Array.from(bytes,c=>c.charCodeAt(0));
}

function pushDenied({android,ios}){
 if(ios)return 'На iPhone відкрий «Параметри» → «Сповіщення» → Escapism і дозволь сповіщення.';
 if(android)return 'У Chrome відкрий інформацію про сайт біля адреси escapism.top → «Дозволи» → «Сповіщення». Також перевір «Налаштування» Android → «Програми» → Chrome → «Сповіщення».';
 return 'Відкрий дозволи сайту escapism.top біля адресного рядка браузера й дозволь сповіщення.';
}

async function renderPushDevice(host,api,settings=false){
 if(!api?.myId())return;
 const owner=api.myId(), platform=pushPlatform();
 const wrap=document.createElement('section');
 wrap.className=settings?'install-steps':'push-onboarding';
 wrap.hidden=!settings;
 wrap.innerHTML=`<h3>${settings?'Сповіщення на телефоні':'Увімкни сповіщення Escapism'}</h3>
  ${settings?'<p>Обери, про що хочеш дізнаватися. Ім’я автора й початок особистого повідомлення можуть відображатися на екрані блокування.</p><div data-push-options></div>':''}
  <div class="push-device-actions">
   <button type="button" class="primary" data-push-enable hidden>Увімкнути на цьому пристрої</button>
   <button type="button" class="secondary" data-push-disable hidden>Вимкнути на цьому пристрої</button>
   <button type="button" class="secondary" data-push-install hidden>Як встановити Escapism</button>
  </div><p role="status" data-push-status></p>`;
 host.append(wrap);
 const status=wrap.querySelector('[data-push-status]'), enable=wrap.querySelector('[data-push-enable]');
 const disable=wrap.querySelector('[data-push-disable]'), install=wrap.querySelector('[data-push-install]');
 const live=()=>wrap.isConnected&&api.myId()===owner;
 const show=message=>{if(live()){wrap.hidden=false;status.textContent=message}};
 if(settings)void renderPushPreferences(wrap,api);
 if(platform.needsInstall){
  show('На iPhone потрібен вебдодаток на Початковому екрані та iOS 16.4 або новіша. Встанови Escapism і відкрий його з Початкового екрана.');
  install.hidden=false;
  install.onclick=()=>{
   communityPage('install');
   document.querySelector('[data-install-platform="apple"]')?.click();
  };
  return;
 }
 if(!platform.supported){
  show('Цей браузер не підтримує push-сповіщення.'+(platform.android?' Відкрий Escapism в актуальній версії Chrome.':''));
  return;
 }
 const allowed=()=>Notification.permission!=='denied';
 let reg,key,current,connected=false;
 function renderState(){
  if(!live())return;
  wrap.hidden=connected&&!settings;
  enable.hidden=connected||!allowed()||!key;
  disable.hidden=!settings||!connected;
  status.textContent=!allowed()?pushDenied(platform):connected?'Сповіщення на цьому пристрої увімкнено.':key?'Отримуй сповіщення, навіть коли Escapism закритий.':'Не вдалося підготувати підключення. Відкрий цей розділ ще раз.';
 }
 if(!allowed()){show(pushDenied(platform));return;}
 try{
  reg=await pushRegistration();
  current=await reg.pushManager.getSubscription();
  connected=Boolean(current&&await api.isPushRegistered(current.endpoint));
  if(!connected){
   const publicKey=await api.pushPublicKey();
   if(publicKey)key=pushKey(publicKey);
  }
 }catch{show('Не вдалося перевірити стан сповіщень. Перевір з’єднання й відкрий цей розділ ще раз.');return;}
 renderState();

 const subscribe=()=>reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
 enable.onclick=async()=>{
  if(!live()||pushChanging)return;
  if(!allowed()){renderState();return;}
  pushChanging=true;enable.disabled=true;
  try{
   // On iOS WebKit must receive subscribe() directly from the button gesture.
   if(!platform.ios&&Notification.permission==='default'){
    const permission=await Notification.requestPermission();
    if(permission!=='granted'){
     renderState();
     if(permission!=='denied')show('Дозволь сповіщення в запиті браузера, щоб підключити пристрій.');
     return;
    }
   }
   if(!live())return;
   current=current||await subscribe();
   if(!live())return;
   try{await api.registerPush(current.toJSON());}
   catch(error){
    // A different account's endpoint cannot be reassigned by the registration RPC.
    if(error?.message!=='subscription belongs to another account')throw error;
    await current.unsubscribe();
    current=null;
    if(!live())return;
    current=await subscribe();
    if(!live())return;
    await api.registerPush(current.toJSON());
   }
   connected=true;
   renderState();
   if(!settings&&live()){
    const notice=document.createElement('p');
    notice.className='push-enabled-status';
    notice.setAttribute('role','status');
    wrap.after(notice);
    notice.textContent='Сповіщення на цьому пристрої увімкнено.';
   }
  }catch{
   renderState();
   if(allowed())show('Не вдалося підключити сповіщення. Перевір з’єднання та спробуй ще раз.');
  }finally{pushChanging=false;enable.disabled=false;}
 };
 disable.onclick=async()=>{
  if(!live()||pushChanging)return;
  pushChanging=true;disable.disabled=true;
  try{
   if(current){await api.unregisterPush(current.endpoint);await current.unsubscribe();}
   current=null;connected=false;
   if(!key){
    const publicKey=await api.pushPublicKey();
    if(publicKey)key=pushKey(publicKey);
   }
   renderState();
   show('Сповіщення на цьому пристрої вимкнено.');
  }catch{show('Не вдалося вимкнути сповіщення. Спробуй ще раз.');}
  finally{pushChanging=false;disable.disabled=false;}
 };
}

async function renderPushPreferences(wrap,api){
 const options=wrap.querySelector('[data-push-options]');
 const owner=api.myId();
 try{
  const prefs=await api.pushPreferences();
  if(!wrap.isConnected||api.myId()!==owner)return;
  options.innerHTML=pushCategories.map(([key,label])=>`<label class="push-option"><input type="checkbox" data-push-kind="${key}" ${prefs[key]?'checked':''}> ${label}</label>`).join('')+'<p role="status" data-push-preferences-status></p>';
  const status=options.querySelector('[data-push-preferences-status]');
  options.querySelectorAll('[data-push-kind]').forEach(input=>input.onchange=async()=>{
   input.disabled=true;
   try{await api.setPushPreferences({[input.dataset.pushKind]:input.checked});status.textContent='Налаштування збережено.';}
   catch{input.checked=!input.checked;status.textContent='Не вдалося зберегти налаштування.';}
   finally{input.disabled=false;}
  });
 }catch{options.textContent='Не вдалося завантажити категорії сповіщень.';}
}

function renderPushSettings(box,api){return renderPushDevice(box,api,true);}
function renderPushOnboarding(box,api){
 if(escapismMobileDevice()||window.matchMedia('(max-width:760px)').matches)return renderPushDevice(box,api);
}

window.escapismDisablePush=async function(api){
 if(!pushPlatform().supported||!api?.myId())return;
 const reg=await navigator.serviceWorker.getRegistration('/');
 const sub=await reg?.pushManager?.getSubscription();
 if(sub&&await api.isPushRegistered(sub.endpoint)){
  await api.unregisterPush(sub.endpoint);
  await sub.unsubscribe();
 }
};
