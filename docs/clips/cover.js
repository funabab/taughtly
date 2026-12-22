// Covers the owner's name and avatar with grey patches in a page being filmed, and keeps doing so
// every 50 ms as the page changes. Run it in the filming tab with the chrome-devtools
// evaluate_script tool, and pass it as navigate_page's initScript when the page reloads. See
// README.md.
(() => {
  // The owner's names as they appear in Jira and Rovo. Word boundaries matter: a bare "Funsho"
  // would also hide the supplier site's address, devfunsho.me.
  const names = /AA\.Funsho|\bFunsho\b|Abdulbassit|Abdullahi|\bfunabab\b/i;
  // The owner's avatar picture: paste the Gravatar hash from its address before filming. It is kept
  // out of the repository because it comes from a private email address.
  const avatar = '';

  if (window.__tlCover) clearInterval(window.__tlCover);
  const style = document.createElement('style');
  style.textContent = `.tl-cover{background:#e2e4e8!important;color:transparent!important;border-radius:6px!important;text-shadow:none!important}
  .tl-cover *{visibility:hidden!important}
  .tl-cover-img{filter:brightness(0) invert(0.9)!important;opacity:1!important;background:#e2e4e8!important;border-radius:50%!important}`;

  const run = () => {
    if (!document.documentElement || !document.body) return;
    if (!style.isConnected) document.documentElement.appendChild(style);
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (names.test(node.nodeValue) && parent && !parent.closest('.tl-cover')) {
        parent.classList.add('tl-cover');
      }
    }
    for (const img of document.querySelectorAll('img')) {
      const src = `${img.currentSrc || img.src || ''} ${img.alt || ''}`;
      if ((avatar && src.includes(avatar)) || names.test(img.alt || '')) {
        img.classList.add('tl-cover-img');
      }
    }
    for (const el of document.querySelectorAll('[aria-label],[title]')) {
      const label = `${el.getAttribute('aria-label') || ''}${el.getAttribute('title') || ''}`;
      if (!names.test(label) || el.closest('.tl-cover')) continue;
      const img = el.querySelector('img');
      if (img) img.classList.add('tl-cover-img');
      else if (el.querySelector('span,svg') && el.getBoundingClientRect().width < 60) {
        el.classList.add('tl-cover');
      }
    }
  };
  run();
  window.__tlCover = setInterval(run, 50);
  return 'ok';
})();
