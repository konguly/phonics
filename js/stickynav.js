// keep the four tabs at the top while the page scrolls: the header sticks, shifted up so that on a narrow
// screen (title on its own row) only the tab row stays in view
const h = document.querySelector('header'), n = h && h.querySelector('nav');
function fit() { if (n) h.style.top = -Math.max(0, n.offsetTop - 8) + 'px'; }
fit(); addEventListener('resize', fit); document.fonts?.ready.then(fit);

// a browser too old for this site (iOS 14 and older): the page stays empty, so say why after a while
setTimeout(() => {
  if (window.APP_READY) return;
  const m = document.createElement('p');
  m.style.cssText = 'margin:16px 24px;padding:12px 16px;border-radius:12px;background:#fff3cd;color:#5c4400;line-height:1.6';
  m.textContent = '網頁還沒載入完成。如果一直停在這裡，可能是瀏覽器版本太舊（iOS 15 以前的 Safari 無法執行本站）：請到「設定 → 一般 → 軟體更新」更新 iPhone，或改用其他較新的裝置。';
  (document.querySelector('main') || document.body).prepend(m);
}, 8000);
