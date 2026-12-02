const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const handlers = {}; let shown, opened;
const self = {
  addEventListener: (name, handler) => { handlers[name] = handler; },
  registration: { showNotification: async (title, options) => { shown = { title, options }; } },
  clients: { openWindow: async url => { opened = url; } },
  location: { origin: 'https://escapism.top' }
};
vm.runInNewContext(fs.readFileSync('supabase/push/push-sw.js', 'utf8'), { self, URL, Set });
(async () => {
  let promise; handlers.push({ data: { json: () => ({ title:'Escapism', body:'Нове повідомлення', page:'messages' }) }, waitUntil: p => { promise=p; } }); await promise;
  assert.equal(shown.options.data.page,'messages');
  handlers.push({ data: { json: () => ({ title:'Escapism', body:'Твої дописи вподобали автори: 3', page:'notifications' }) }, waitUntil: p => { promise=p; } }); await promise;
  assert.equal(shown.options.tag,'esc-likes'); assert.equal(shown.options.renotify,false);
  handlers.push({ data: { json: () => ({ title:'Escapism', body:'Нових запрошень у друзі: 2', page:'friends' }) }, waitUntil: p => { promise=p; } }); await promise;
  assert.equal(shown.options.tag,'esc-friend-requests'); assert.equal(shown.options.renotify,false);
  handlers.notificationclick({notification:{data:{page:'https://evil.example'},close(){}},waitUntil:p=>{promise=p;}}); await promise;
  assert.equal(opened,'https://escapism.top/?notification=notifications');
  console.log('Push handler shows notifications and rejects external click destinations.');
})().catch(error => { console.error(error); process.exitCode=1; });
