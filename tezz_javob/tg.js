// Сайт как веб-приложение внутри Telegram-бота @JavobTezz_bot.
// В обычном браузере этот файл ничего не делает.
(() => {
  let saved = null;
  try { saved = sessionStorage.getItem('__telegram__initParams'); } catch (_) {}
  const inside = /tgWebApp/.test(location.hash) || Boolean(window.TelegramWebviewProxy) || (saved && saved !== '{}');
  if (!inside) return;

  const s = document.createElement('script');
  s.src = 'https://telegram.org/js/telegram-web-app.js';
  s.onload = () => {
    const tg = window.Telegram && window.Telegram.WebApp;
    if (!tg) return;
    tg.ready();
    tg.expand();
    document.documentElement.classList.add('in-telegram');
    // Чат с ботом уже открыт под приложением: кнопка просто возвращает в него.
    document.addEventListener('click', (e) => {
      const a = e.target.closest('a[href*="t.me/JavobTezz_bot"]');
      if (!a) return;
      e.preventDefault();
      tg.close();
    });
  };
  document.head.append(s);
})();
