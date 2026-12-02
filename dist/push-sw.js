/* Service worker for future Web Push. Deliberately does not cache private site data. */
self.addEventListener('push', event => {
  let payload = {};
  try { payload = event.data?.json() || {}; } catch { /* Use a generic notification. */ }
  const allowed = new Set(['messages', 'friends', 'notifications', 'contests', 'home', 'mafia']);
  const page = allowed.has(payload.page) ? payload.page : 'notifications';
  const title = typeof payload.title === 'string' ? payload.title.slice(0, 80) : 'Escapism';
  const contest=page==='contests'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(payload.contest||'')&&[1,2,3].includes(payload.round);
  const body = typeof payload.body === 'string' ? payload.body.slice(0, contest?430:160) : 'У тебе нове сповіщення.';
  const tag = body.startsWith('Твої дописи вподобали автори:') ? 'esc-likes' : body.startsWith('Нових запрошень у друзі:') ? 'esc-friend-requests' : body.startsWith('Прийнятих запрошень у друзі за добу:') ? 'esc-friend-accepted' : undefined;
  event.waitUntil((async () => {
    let previous = [];
    if (tag && typeof self.registration.getNotifications === 'function') {
      try { previous = await self.registration.getNotifications({tag}); } catch { /* Keep delivery available. */ }
    }
    await self.registration.showNotification(title, {
      body, ...(tag ? {tag, renotify: false} : {}), icon: '/icons/esc-app-512.png', badge: '/icons/esc-app-192.png', data: { page, ...(contest?{contest:payload.contest,round:payload.round}:{}) }, ...(contest?{actions:[{action:'submit',title:'Надіслати твір'}]}:{})
    });
    for (const notice of previous) notice.close();
  })());
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const allowed = new Set(['messages', 'friends', 'notifications', 'contests', 'home', 'mafia']);
  const page = allowed.has(event.notification.data?.page) ? event.notification.data.page : 'notifications';
  const url = new URL('/', self.location.origin);
  url.searchParams.set('notification', page);
  const {contest,round}=event.notification.data||{};
  if(page==='contests'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(contest||'')&&[1,2,3].includes(round)){
    url.searchParams.set('contest',contest);
    url.searchParams.set('round',String(round));
  }
  event.waitUntil(self.clients.openWindow(url.href));
});
