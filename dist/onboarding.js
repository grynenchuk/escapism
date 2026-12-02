(() => {
 const publicSteps = [
  ['Перший екран', 'Познайомся з Escapism і побач, скільки людей та творів уже у просторі.', '#landing-title', '1'],
  ['Живий аркуш', 'Приміряй п’ять шрифтів до уривка й відкрий повний твір.', '.landing-fonts', '2'],
  ['Напрями', 'Обери, що тобі близьке: читання, авторство, спільноти або інший напрям.', '#landing-role-list', '3'],
  ['Гостьовий перегляд', 'За цією кнопкою відкривається стрічка, яку можна читати без входу.', '#guest-continue'],
  ['Вхід через Google', 'Увійди, щоб публікувати, зберігати тексти й долучатися до розмов.', '#start']
 ];
 const guestSteps = [
  ['Головна гостя', 'Переглядай відкриті добірки та профілі.', '[data-guest-nav="home"]', 'home'],
  ['Дописи', 'Читай публічні твори. Для вподобань і збереження потрібен вхід.', '[data-guest-nav="feed"]', 'feed'],
  ['Форум', 'Читай відкриті теми й обговорення.', '[data-forum-sort], #guest-content h3', 'forum'],
  ['Спільний чат', 'Читай загальну розмову. Увійди, щоб написати.', '#guest-content .shared-chat-log, #guest-content h3', 'chat'],
  ['Події', 'Добирай літературні події за типом.', '#guest-event-type', 'events'],
  ['Конкурси', 'Переглядай відкриті оголошення.', '[data-guest-nav="contests"]', 'contests']
 ];
 // [section, title, explanation, target, optional tab to reveal]
 const memberSteps = [
  ['home','Головна','Тут зібрані персональна стрічка й добірки Escapism.','.home-tabs'],
  ['home','Популярні тексти','Відкрий добірку популярних творів.','[data-home-tab="popular"]'],
  ['home','Книги','Тут є книжки для читання на Escapism і видані книги. Жанр можна змінити у фільтрі.','[data-home-tab="books"]'],
  ['home','Статті','Відкривай літературні статті й переходь до матеріалу з добірки.','[data-home-tab="articles"]'],
  ['home','Форум','Обирай категорію, створи тему, відповідай і голосуй.','[data-home-tab="forum"]'],
  ['home','Спільний чат','Пиши спільноті, відповідай із цитатою і надсилай стікери. Нік веде до профілю.','[data-home-tab="chat"]'],
  ['home','Дуелі на головній','Переглядай відкриті поетичні поєдинки.','[data-home-tab="duels"]'],
  ['home','Автори й знайомства','У добірках є автори, яких читають, нові голоси та потенційні друзі.','[data-home-tab="authors"]'],
  ['allduels','Тема тижня','Візьми тему за основу нового твору.','[data-duel-view="weekly"]'],
  ['home','Жанр книжок','Обери жанр або обмеж добірку виданими книгами чи книжками для читання на Escapism.','#home-book-genre','[data-home-tab="books"]'],
  ['home','Усі автори','Шукай нові голоси або знайомся з учасниками простору.','[data-home-tab="allauthors"]'],
  ['feed','Дописи','Читай стрічку й відфільтровуй її за аудиторією та типом дописів.','.feed-tools'],
  ['feed','Створити допис','Відкрий редактор, щоб написати текст. Незавершений допис можна очистити разом із вкладеннями.','#new-public-post'],
  ['allevents','Події','Шукай читання, зустрічі й конкурси за датою, місцем або категорією.','.event-filters'],
  ['profile','Моя сторінка','Тут твоя анкета, публікації та посилання.','#community-content #community-profile-edit'],
  ['profile','Кастомізувати профіль','В активному Premium доступні палітри, обкладинки, рамки й фони. Відкрий редактор анкети, щоб приміряти оформлення.','#community-content #customize-author-profile','#community-content #community-profile-edit'],
  ['friends','Мої друзі', 'Переглядай друзів, запити та запрошення.','#friends-search'],
  ['mycommunities','Мої спільноти','Знаходь літературні кола та відкривай спільноти, до яких долучився.','#groups-discover'],
  ['messages','Мої повідомлення','Пиши особисто або в групі. Тут також є відповіді, реакції та закріплення.'],
  ['contests','Мої конкурси','Переглянь свої конкурси, відкрий умови та дедлайни або створи власний.','.contest-directory-tools'],
  ['allcontests','Конкурси спільноти','Знайди конкурс за форматом, внеском або призом. Сітка доступна на сторінці турніру.','#contest-filters'],
  ['judging','Суддівство','Тут з’являються конкурси, де ти судиш роботи.'],
  ['duels','Мої дуелі','Керуй викликами та власними поєдинками.'],
  ['allduels','Рейтинг і теми дуелей','Відкрий поєдинки спільноти, рейтинг та архів.','#duel-ranking'],
  ['works','Моя творчість','Тут твій творчий зошит, рукописи, статті та ритм письма.'],
  ['works','Рукописи','Створи книгу, додавай глави й персонажів.','#book-create','[data-studio-tab="books"]'],
  ['works','Твій творчий ритм','Стеж за особистою метою у символах і спільним прогресом місяця.','.writing-dashboard'],
  ['works','Мої статті','Створюй статті та зберігай їх як чернетки до публікації.','#community-content #article-create','[data-studio-tab="myarticles"]'],
  ['library','Моя бібліотека','Відкривай збережені книжки та повертайся на останнє місце читання.','#library-find-books'],
  ['achievements','Мої ачивки','Перемикай щотижневі й загальні цілі та переглядай винагороди в іскрах.','[data-ach-tab="weekly"]'],
  ['shop','Магазин іскор','Переглядай баланс, значки й плани Premium.','.spark-shop-tabs'],
  ['shop','Premium і просування','Premium відкриває оформлення профілю. Кредит просування можна використати в магазині.','[data-shop-section="premium"]'],
  ['discover','Пошук','Знаходь авторів за іменем або псевдонімом.','#author-search'],
  ['shelf','Збережене','Повертайся до збережених дописів та матеріалів.'],
  ['consultants','Консультації','Знайди фахівця з редактури, перекладу чи іншої літературної справи.','#consult-offer-toggle'],
  ['mafia','Літературна мафія','Знайди кімнату або запроси друзів зіграти.'],
  ['install','Встановити додаток','Додай Escapism на головний екран телефону чи комп’ютера.'],
  ['referral','Реферальна програма','Скопіюй своє посилання й запроси друга. Умови винагороди є на сторінці.','#community-referral-program button'],
  ['support','Підтримати проєкт','Тут зібрані способи підтримки Escapism.'],
  ['settings','Шрифт і стрічка','Зміни шрифт або обери жанри й напрями для своєї стрічки.','#font-style'],
  ['notifications','Сповіщення','Тут видно реакції, запрошення та подарунки. Можна також увімкнути сповіщення на телефоні.','#header-notifications'],
  ['admin','Адмінка','Службові дії доступні тільки власнику.','#admin-query']
 ];
 let dialog, card, focusRing, picker, itinerary, index, frame, target, previousFocus, observer;

 function visible(selector) {
  if (!selector) return null;
  return [...document.querySelectorAll(selector)].find(node => node.getClientRects().length && getComputedStyle(node).visibility === 'visible') || null;
 }

 function clippedRect(element) {
  if (!element?.isConnected || !element.getClientRects().length) return null;
  const rect = element.getBoundingClientRect();
  const bounds = {left: Math.max(0, rect.left - 4), right: Math.min(innerWidth, rect.right + 4),
   top: Math.max(0, rect.top - 4), bottom: Math.min(innerHeight, rect.bottom + 4)};
  for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
   const style = getComputedStyle(parent);
   if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
   const clip = parent.getBoundingClientRect();
   if (style.overflowX !== 'visible') {
    bounds.left = Math.max(bounds.left, clip.left + parent.clientLeft);
    bounds.right = Math.min(bounds.right, clip.left + parent.clientLeft + parent.clientWidth);
   }
   if (style.overflowY !== 'visible') {
    bounds.top = Math.max(bounds.top, clip.top + parent.clientTop);
    bounds.bottom = Math.min(bounds.bottom, clip.top + parent.clientTop + parent.clientHeight);
   }
  }
  return bounds.right > bounds.left && bounds.bottom > bounds.top ? bounds : null;
 }

 function position() {
  if (!dialog?.open) return;
  const rect = clippedRect(target);
  focusRing.hidden = !rect;
  dialog.classList.toggle('guide-with-focus', Boolean(rect));
  if (!rect) return;
  const {left,right,top,bottom} = rect;
  Object.assign(focusRing.style, {left: left+'px', top: top+'px', width: right-left+'px', height: bottom-top+'px'});
  card.classList.toggle('at-top', (top + bottom) / 2 > innerHeight / 2);
  card.classList.toggle('guide-left', innerWidth > 760 && (left + right) / 2 > innerWidth / 2);
 }

 function queuePosition() {
  if (!dialog?.open || frame) return;
  frame = requestAnimationFrame(() => {
   frame = 0;
   if (!dialog.open) return;
   position();
   queuePosition();
  });
 }

 function selectStep(next) {
  observer?.disconnect();
  target = null;
  index = next;
  const step = itinerary[index];
  picker.value = String(index);
  dialog.querySelector('[data-guide-count]').textContent = `${index + 1} / ${itinerary.length}`;
  dialog.querySelector('#guide-step-title').textContent = step.title;
  dialog.querySelector('#guide-step-copy').textContent = step.copy;
  dialog.querySelector('[data-guide-prev]').disabled = index === 0;
  dialog.querySelector('[data-guide-next]').textContent = index === itinerary.length - 1 ? 'Завершити' : 'Далі';
  card.classList.remove('at-top','guide-left');
  if (step.mode === 'guest' && step.section) {
   window.escapismGuestBrowse?.(step.section);
  }
  if (step.mode === 'member' && step.section) {
   if (!document.body.classList.contains('community-mode')) communityPage(step.section);
   else if (new URL(location.href).searchParams.get('section') !== step.section ||
            (step.selector === '#community-content #community-profile-edit' && !visible(step.selector))) navigateCommunity(step.section);
  }
  if (step.mode === 'public' && step.section && matchMedia('(max-width:760px)').matches) {
   const dot = visible(`[data-mobile-step-target="${step.section}"]`);
   if (dot && dot.getAttribute('aria-current') !== 'step') dot.click();
  }
  let opened = false;
  function reveal() {
   if (!opened && !visible(step.selector)) {
    const opener = visible(step.open);
    if (opener) {
     opened = true;
     if (opener.getAttribute('aria-pressed') !== 'true' && opener.getAttribute('aria-selected') !== 'true') opener.click();
    }
   }
   const element = visible(step.selector);
   const fallback = !step.open && (step.mode === 'member'
    ? visible('#community-content h3, #community-content h2, #community-content h4')
    : step.mode === 'guest' ? visible(`[data-guest-nav="${step.section}"], #guest-content h2`) : null);
   const destination = element || fallback || null;
   if (destination !== target) {
    target = destination;
    target?.scrollIntoView({block:'center', inline:'nearest', behavior:'instant'});
   }
   queuePosition();
  }
  observer = new MutationObserver(reveal);
  observer.observe(document.querySelector('#app') || document.body, {childList:true,subtree:true,attributes:true,attributeFilter:['hidden','class','aria-pressed','aria-selected']});
  reveal();
 }

 function start() {
  if (dialog?.open) return;
  previousFocus = document.activeElement;
  const mode = document.body.classList.contains('signed-in') ? 'member' :
   document.body.classList.contains('guest-browsing') ? 'guest' : 'public';
  itinerary = mode === 'member' ? memberSteps
   .filter(([section]) => !['admin','judging'].includes(section) || document.querySelector(`[data-community-tab="${section}"]`))
   .map(([section,title,copy,selector,open]) => ({mode,section,title,copy,selector,open})) :
   (mode === 'guest' ? guestSteps : publicSteps).map(([title,copy,selector,section]) => ({mode,title,copy,selector,section}));
  if (!dialog) {
   dialog = document.createElement('dialog');
   dialog.className = 'site-guide';
   dialog.setAttribute('aria-labelledby','guide-step-title');
   dialog.setAttribute('aria-describedby','guide-step-copy');
   dialog.innerHTML = `<div class="onboarding-focus" aria-hidden="true" hidden></div><section class="onboarding-card">
    <div class="onboarding-card-top"><span class="onboarding-brand-mark" aria-hidden="true">✦</span><span>Путівник · <span data-guide-count></span></span><button type="button" class="onboarding-close" data-guide-close aria-label="Закрити путівник">×</button></div>
    <h2 id="guide-step-title" aria-live="polite"></h2><p id="guide-step-copy"></p>
    <label class="onboarding-font-choice">Перейти до розділу<select data-guide-picker></select></label>
    <div class="onboarding-actions"><button type="button" class="secondary" data-guide-prev>Назад</button><button type="button" class="primary" data-guide-next>Далі</button></div></section>`;
   document.body.append(dialog);
   card = dialog.querySelector('.onboarding-card');
   focusRing = dialog.querySelector('.onboarding-focus');
   picker = dialog.querySelector('[data-guide-picker]');
   picker.onchange = () => selectStep(Number(picker.value));
   dialog.querySelector('[data-guide-prev]').onclick = () => selectStep(index - 1);
   dialog.querySelector('[data-guide-next]').onclick = () => index + 1 === itinerary.length ? dialog.close() : selectStep(index + 1);
   dialog.querySelector('[data-guide-close]').onclick = () => dialog.close();
   dialog.addEventListener('close', () => {
    observer?.disconnect();
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    target = null;
    if (previousFocus?.isConnected) previousFocus.focus({preventScroll:true});
   });
   window.addEventListener('resize', () => {
    if (dialog.open) target?.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
   });
  }
  picker.replaceChildren(...itinerary.map((step,i) => new Option(step.title,String(i))));
  dialog.showModal();
  selectStep(0);
  dialog.querySelector('[data-guide-next]').focus({preventScroll:true});
 }

 document.addEventListener('click', event => {
  if (!event.target.closest?.('#header-guide, [data-open-site-guide]')) return;
  event.preventDefault();
  start();
 });
 window.escapismOnboarding = { start };
})();
