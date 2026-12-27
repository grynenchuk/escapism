// No remote data provider is configured during the migration.
document.body.classList.remove('auth-loading');
document.querySelector('#auth-initializing')?.remove();
const status = document.querySelector('#cloud-status');
if (status) status.textContent = 'Вхід і стрічка тимчасово недоступні';
for (const button of document.querySelectorAll(
  '#headerStart, #start, #guide-start, #gate-start, #landing-login, #guest-continue'
)) {
  button.disabled = true;
  button.textContent = button.id === 'guest-continue'
    ? 'Стрічка тимчасово недоступна'
    : 'Вхід тимчасово недоступний';
}
