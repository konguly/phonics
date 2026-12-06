// keep the four tabs at the top while the page scrolls: the header sticks, shifted up so that on a narrow
// screen (title on its own row) only the tab row stays in view
const h = document.querySelector('header'), n = h && h.querySelector('nav');
function fit() { if (n) h.style.top = -Math.max(0, n.offsetTop - 8) + 'px'; }
fit(); addEventListener('resize', fit); document.fonts?.ready.then(fit);
