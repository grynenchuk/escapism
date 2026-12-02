async function escapismAdminPage(box){
 const api=window.escapismSocial;if(api?.myId()!==waldenAuthorId){box.textContent='Доступ обмежено.';return}
 box.innerHTML=`<div class="eyebrow">ТВІЙ ПРОСТІР</div><h3>Адмінка</h3><section id="admin-posthog" class="settings-section"></section><section class="settings-section"><div id="registration-count"></div></section><section class="settings-section"><h4>Активність</h4><div id="admin-activity">Завантажуємо…</div><p class="muted">Онлайн показує видимих авторів із відкритим додатком. Повернення рахується за різними днями активності від запуску цієї статистики.</p></section><section class="settings-section"><h4>Іскри користувачів</h4><label class="field">Знайти за ім’ям або псевдонімом<input id="admin-query" type="search" maxlength="80" placeholder="Ім’я автора"></label><button class="secondary" id="admin-search">Знайти</button><div id="admin-results"></div><div id="admin-adjust" hidden><p id="admin-selected"></p><label class="field">Кількість іскор (для списання додай мінус)<input id="admin-amount" type="number" min="-1000000" max="1000000" step="1"></label><label class="field">Причина<textarea id="admin-reason" maxlength="500"></textarea></label><button class="primary" id="admin-submit">Змінити баланс</button><p id="admin-status" role="status"></p></div></section><section class="settings-section"><h4>Журнал операцій</h4><div id="admin-history">Завантажуємо…</div></section><section class="settings-section"><div id="support-inbox"></div></section>`;
 void renderAdminPostHog(box.querySelector('#admin-posthog'),api);
 let activity=box.querySelector('#admin-activity');function onlineLabel(){let online=window.escapismOnline;let el=box.querySelector('#admin-online');if(el)el.textContent=online?.ready?String(online.ids.size):'недоступно'};window.addEventListener('escapism-presence',function updateOnline(){if(!box.isConnected){window.removeEventListener('escapism-presence',updateOnline);return}onlineLabel()});api.adminActivityStats().then(d=>{if(!box.isConnected)return;activity.innerHTML=`<div class="admin-stat-grid"><div><strong>${Number(d.today)||0}</strong><span>реєстрацій сьогодні</span></div><div><strong>${Number(d.week)||0}</strong><span>за останні 7 днів</span></div><div><strong>${Number(d.month)||0}</strong><span>за останні 30 днів</span></div><div><strong id="admin-online">…</strong><span>онлайн зараз</span></div><div><strong>${Number(d.active_today)||0}</strong><span>активні сьогодні</span></div><div><strong>${Number(d.returned)||0}</strong><span>повернулися в інший день</span></div><div><strong>${Number(d.one_day)||0}</strong><span>поки один день активності</span></div></div><p class="muted">Облік активності ведеться від запуску статистики; дані за попередні дні не відновлюються.</p>`;onlineLabel()}).catch(()=>{if(box.isConnected)activity.textContent='Не вдалося завантажити статистику.'});
 void loadRegisteredCount(box,api);void loadSupportInbox(box,api);let selected=null,pending=null;const results=box.querySelector('#admin-results'),panel=box.querySelector('#admin-adjust'),status=box.querySelector('#admin-status');
 async function history(){try{let rows=await api.adminSparkHistory();if(box.isConnected)box.querySelector('#admin-history').innerHTML=rows.length?rows.map(r=>`<article class="support-request"><strong>${esc(r.alias||'Автор')} · ${Number(r.amount)>0?'+':''}${esc(r.amount)} іскор</strong><small>${esc(new Date(r.created_at).toLocaleString('uk-UA'))} · адміністратор ${esc(r.admin_id)}</small><p>${esc(r.reason)}</p></article>`).join(''):'<p class="muted">Операцій поки немає.</p>'}catch{if(box.isConnected)box.querySelector('#admin-history').textContent='Не вдалося завантажити журнал.'}}void history();
 box.querySelector('#admin-search').onclick=async()=>{let q=box.querySelector('#admin-query').value.trim();if(q.length<2){results.textContent='Введи щонайменше дві літери.';return}results.textContent='Шукаємо…';panel.hidden=true;selected=null;try{let users=await api.adminFindUsers(q);results.innerHTML=users.length?users.map((u,i)=>`<button type="button" class="secondary" data-admin-user="${i}">${esc(u.alias||u.name||'Автор')} ${u.alias&&u.name?'· '+esc(u.name):''}</button>`).join(''):'Авторів не знайдено.';results.querySelectorAll('[data-admin-user]').forEach(b=>b.onclick=()=>{selected=users[Number(b.dataset.adminUser)];pending=null;box.querySelector('#admin-selected').textContent='Обрано: '+(selected.alias||selected.name)+' · '+selected.user_id;panel.hidden=false;status.textContent=''})}catch{results.textContent='Не вдалося виконати пошук.'}};
 box.querySelector('#admin-submit').onclick=async e=>{let amount=Number(box.querySelector('#admin-amount').value),reason=box.querySelector('#admin-reason').value.trim();if(!selected||!Number.isSafeInteger(amount)||!amount||Math.abs(amount)>1000000||reason.length<3){status.textContent='Вкажи цілу кількість іскор та причину (від 3 символів).';return}let signature=JSON.stringify([selected.user_id,amount,reason]);if(!pending||pending.signature!==signature)pending={signature,id:crypto.randomUUID()};if(!confirm(`${amount>0?'Нарахувати':'Списати'} ${Math.abs(amount)} іскор: ${selected.alias||selected.name}?\nПричина: ${reason}`))return;e.currentTarget.disabled=true;try{let balance=await api.adminSparkAdjust(selected.user_id,amount,reason,pending.id);pending=null;status.textContent='Збережено. Баланс користувача: '+balance+' іскор.';void history()}catch{status.textContent='Не вдалося підтвердити операцію. Повтори з тими ж даними або перевір баланс і журнал.'}finally{e.currentTarget.disabled=false}};
}

async function renderAdminPostHog(slot, api) {
 const labels = {home:'Головна',feed:'Дописи',books:'Книги',articles:'Статті',contests:'Конкурси',duels:'Дуелі',communities:'Спільноти',forum:'Форум',chat:'Чат',profile:'Профіль',settings:'Налаштування',other:'Інші'};
 const number = new Intl.NumberFormat('uk-UA');
 const value = n => Number.isSafeInteger(n) && n >= 0 ? number.format(n) : '—';
 slot.innerHTML = `<h4>Аналітика</h4><p role="status" data-ph-status>Перевіряємо підключення PostHog…</p>
 <div data-ph-setup hidden><p>Параметри серверної функції в Supabase</p>
 <ul><li><code>POSTHOG_HOST</code> — регіон проєкту</li><li><code>POSTHOG_PROJECT_ID</code> — числовий ID проєкту</li><li><code>POSTHOG_PERSONAL_API_KEY</code> — ключ із правом читати запити</li></ul></div>
 <div class="admin-stat-grid" data-ph-cards></div><div data-ph-detail></div>
 <button type="button" class="secondary" data-ph-refresh>Оновити</button>`;
 const status = slot.querySelector('[data-ph-status]');
 const setup = slot.querySelector('[data-ph-setup]');
 const cards = slot.querySelector('[data-ph-cards]');
 const detail = slot.querySelector('[data-ph-detail]');
 const refresh = slot.querySelector('[data-ph-refresh]');
 const card = (label,n) => `<div><strong>${value(n)}</strong><span>${label}</span></div>`;
 function showMetrics(data, accounts) {
  cards.innerHTML = card('Зареєстровані акаунти · база Escapism',accounts?.total)
   +card('Нові реєстрації за 30 днів · база Escapism',accounts?.month)
   +card('Активні відвідувачі за 30 днів · PostHog',data?.visitors)
   +card('Перегляди за 30 днів · PostHog',data?.views);
 }
 function render(data) {
  const routes = data.routes.filter(([route]) => Object.hasOwn(labels,route));
  const rank = routes.map(([route,n])=>`<li>${labels[route]} · ${value(n)}</li>`).join('');
  const days = data.days.filter(([day])=>/^\d{4}-\d{2}-\d{2}$/.test(day));
  const max = Math.max(1,...days.map(([,n])=>n));
  const trend = days.map(([day,n])=>`<tr><th scope="row">${day}</th><td><meter min="0" max="${max}" value="${n}">${value(n)}</meter> ${value(n)}</td></tr>`).join('');
  const hours = new Map(data.hours.map(([day,hour,n])=>[`${day}:${hour}`,n]));
  const hourMax = Math.max(1,...hours.values());
  const heat = ['Пн','Вт','Ср','Чт','Пт','Сб','Нд'].map((day,i)=>`<tr><th scope="row">${day}</th>${Array.from({length:24},(_,hour)=>{
   const n=hours.get(`${i+1}:${hour}`)||0;
   return `<td style="background-color:rgb(140 57 75 / ${n/hourMax*.65})">${value(n)}</td>`;
  }).join('')}</tr>`).join('');
  const [home,auth] = data.funnel;
  const percent = home ? new Intl.NumberFormat('uk-UA',{style:'percent',maximumFractionDigits:1}).format(auth/home) : '—';
  detail.innerHTML = `<h5>Популярні розділи</h5>${rank?`<ol>${rank}</ol>`:'<p>Переглядів поки немає.</p>'}
  <h5>Щоденний тренд переглядів</h5>${trend?`<table><thead><tr><th>Дата</th><th>Перегляди</th></tr></thead><tbody>${trend}</tbody></table>`:'<p>Поки немає даних.</p>'}
  <h5>Активність за годинами · Київ</h5>${data.hours.length?`<div class="admin-ph-heat" tabindex="0" role="region" aria-label="Перегляди за днем та годиною"><table><thead><tr><th>День</th>${Array.from({length:24},(_,i)=>`<th scope="col">${i}:00</th>`).join('')}</tr></thead><tbody>${heat}</tbody></table></div>`:'<p>Поки немає даних.</p>'}
  <h5>Головна → початок входу або реєстрації</h5><p>${value(home)} → ${value(auth)} · ${percent}</p><p class="muted">Рахуються відвідувачі, які відкрили головну й згодом почали вхід у межах періоду. Завершену реєстрацію показує картка з бази Escapism.</p>
  <h5>Підказки</h5>${routes.length?`<p>Найбільше переглядів у розділу «${labels[routes[0][0]]}» — ${value(routes[0][1])} за 30 днів.</p>`:'<p>Для підказок поки бракує даних.</p>'}`;
 }
 async function load() {
  refresh.disabled = true;
  status.textContent = 'Перевіряємо підключення PostHog…';
  setup.hidden = true;
  detail.innerHTML = '';
  showMetrics();
  try {
   const data = await api.adminPostHog();
   if (!slot.isConnected || api.myId() !== waldenAuthorId) return;
   if (data?.status === 'not_configured' || data?.status === 'invalid_configuration') {
    status.textContent = data.status === 'not_configured' ? 'PostHog не підключено' : 'PostHog не підключено. Перевір параметри.';
    setup.hidden = false;
    detail.innerHTML = '<p class="muted">Популярні розділи, тренд, теплова карта, воронка й підказки з’являться після підключення та надходження подій.</p>';
    return;
   }
   if (data?.status !== 'connected') throw new Error();
   const accounts = await api.adminActivityStats().catch(()=>null);
   if (!slot.isConnected || api.myId() !== waldenAuthorId) return;
   status.textContent='PostHog підключено · останні 30 днів';
   showMetrics(data,accounts);
   render(data);
  } catch {
   if (!slot.isConnected || api.myId() !== waldenAuthorId) return;
   status.textContent='Не вдалося перевірити підключення PostHog.';
   showMetrics();
   detail.innerHTML='';
  } finally {
   refresh.disabled = false;
  }
 }
 refresh.onclick = load;
 await load();
}
