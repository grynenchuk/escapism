(function () {
 const intro = document.querySelector('.landing-welcome');
 const benefits = document.querySelector('.landing-benefits');
 const controls = document.querySelector('.mobile-landing-controls');
 if (!intro || !benefits || !controls) return;

 const main = intro.parentElement;
 const actions = intro.querySelector('.landing-welcome-actions');
 const originalNext = actions.nextSibling;
 const mobileActions = controls.querySelector('[data-mobile-landing-actions]');
 const previous = controls.querySelector('[data-mobile-step-back]');
 const next = controls.querySelector('[data-mobile-step-next]');
 const count = controls.querySelector('[data-mobile-step-count]');
 const dots = [...controls.querySelectorAll('[data-mobile-step-target]')];
 const headings = ['#landing-title', '#landing-sheet-title', '#landing-benefits-heading']
  .map(selector => main.querySelector(selector));
 const viewport = matchMedia('(max-width: 760px)');
 let step = 1;
 let gesture;

 function show(target, focus = false) {
  if (!viewport.matches || target < 1 || target > dots.length) return;
  step = target;
  main.dataset.mobileLandingStep = String(step);
  count.textContent = `Крок ${step} з ${dots.length}`;
  previous.disabled = step === 1;
  next.disabled = step === dots.length;
  dots.forEach((dot, index) => {
   if (index + 1 === step) dot.setAttribute('aria-current', 'step');
   else dot.removeAttribute('aria-current');
  });
  if (focus) {
   const heading = headings[step - 1];
   heading.tabIndex = -1;
   heading.focus({ preventScroll: true });
   heading.scrollIntoView({ block: 'nearest', behavior: 'instant' });
  }
 }

 function sync() {
  controls.hidden = !viewport.matches;
  if (viewport.matches) {
   mobileActions.append(actions);
   show(step);
  } else {
   if (actions.parentNode === mobileActions) originalNext.parentNode.insertBefore(actions, originalNext);
   delete main.dataset.mobileLandingStep;
  }
 }

 previous.addEventListener('click', () => show(step - 1, true));
 next.addEventListener('click', () => show(step + 1, true));
 dots.forEach(dot => dot.addEventListener('click', () => show(Number(dot.dataset.mobileStepTarget), true)));
 for (const panel of [intro, benefits]) {
  panel.addEventListener('pointerdown', event => {
   if (!viewport.matches || !event.isPrimary || event.pointerType === 'mouse' ||
       event.target.closest('button, a, input, textarea, select, .landing-role-panel')) return;
   gesture = { id: event.pointerId, x: event.clientX, y: event.clientY };
  }, { passive: true });
  panel.addEventListener('pointerup', event => {
   if (gesture?.id !== event.pointerId) return;
   const dx = event.clientX - gesture.x;
   const dy = event.clientY - gesture.y;
   gesture = undefined;
   if (Math.abs(dx) >= 55 && Math.abs(dx) > 1.4 * Math.abs(dy)) show(step + (dx < 0 ? 1 : -1), true);
  }, { passive: true });
  panel.addEventListener('pointercancel', () => { gesture = undefined; }, { passive: true });
 }
 viewport.addEventListener('change', sync);
 sync();
})();
