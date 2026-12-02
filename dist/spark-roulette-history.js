// Renders a private, account-scoped history of completed roulette spins.
window.escLoadSparkRouletteHistory = async function (container) {
  if (!container || !window.escapismSocial?.sparkRouletteHistory) return;
  container.replaceChildren(Object.assign(document.createElement('p'), { textContent: 'Завантажуємо архів…' }));
  try {
    const rows = await window.escapismSocial.sparkRouletteHistory(30);
    if (!container.isConnected) return;
    if (!rows.length) {
      container.replaceChildren(Object.assign(document.createElement('p'), { textContent: 'Тут з’являться результати твоїх запусків.' }));
      return;
    }
    const rarityLabels = { legendary: 'Легендарний', rare: 'Рідкісний', epic: 'Епічний', uncommon: 'Незвичайний', common: 'Звичайний', none: 'Без призу' };
    const prizeLabel = row => {
      if (row.prize_code === 'premium_90_unique') return `Premium на 90 днів і значок «${window.escSparkBadgeName?.(row.badge_id) || 'унікальний'}»`;
      if (row.prize_code === 'premium_90') return 'Premium на 90 днів';
      if (row.prize_code?.startsWith('spark_')) return `${Number(row.prize_code.slice(6)).toLocaleString('uk-UA')} іскор`;
      if (row.badge_id != null) {
        const type = row.prize_code === 'unique_badge' ? 'Унікальний' : row.prize_code === 'random_animated_badge' ? 'Рухомий' : row.prize_code === 'random_color_badge' ? 'Кольоровий' : 'Звичайний';
        return `${type} значок «${window.escSparkBadgeName?.(row.badge_id) || 'Значок'}»`;
      }
      if (row.promotion_hours) return `Просування допису на ${row.promotion_hours} год.`;
      return row.prize_code === 'no_prize' ? 'Цього разу без призу' : 'Приз не визначено';
    };
    const fragment = document.createDocumentFragment();
    for (const row of rows) {
      const item = document.createElement('article');
      item.className = 'spark-roulette-history-item';
      item.dataset.rarity = row.rarity || 'none';
      const icon = document.createElement('span');
      icon.className = 'spark-roulette-history-icon';
      if (row.badge_id != null && window.escBadge) icon.innerHTML = window.escBadge(row.badge_id);
      else icon.textContent = row.prize_code?.startsWith('promotion_') || row.prize_code?.startsWith('spark_') ? '✦' : row.prize_code?.startsWith('premium_') ? '♛' : '·';
      const details = document.createElement('span');
      details.className = 'spark-roulette-history-details';
      const prize = document.createElement('strong');
      prize.textContent = prizeLabel(row);
      const meta = document.createElement('small');
      const date = row.created_at ? new Date(row.created_at).toLocaleString('uk-UA', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
      meta.textContent = [rarityLabels[row.rarity] || 'Результат', date].filter(Boolean).join(' · ');
      details.append(prize, meta);
      item.append(icon, details);
      fragment.append(item);
    }
    container.replaceChildren(fragment);
  } catch {
    if (container.isConnected) container.replaceChildren(Object.assign(document.createElement('p'), { textContent: 'Не вдалося завантажити архів. Онови сторінку й спробуй ще раз.' }));
  }
};
