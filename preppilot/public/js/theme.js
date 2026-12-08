// Applies the saved colour theme before the page paints (no flash). Loaded as a classic script in every page head.
(function () {
  var t = null;
  try { t = localStorage.getItem('pp-theme'); } catch (e) { /* storage blocked */ }
  if (t !== 'light' && t !== 'dark') t = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = t;
})();
