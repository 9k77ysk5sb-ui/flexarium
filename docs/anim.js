// Animations de changement de menu et de page (Flexarium)
(function(){
  var calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (calme) return;
  var html = document.documentElement;
  var vt = 'onpagereveal' in window; // transitions de page natives (Chrome, Edge, Safari récents)
  if (!vt) html.classList.add('flx-fb');

  addEventListener('pageshow', function(){ html.classList.remove('flx-leave'); });

  function arrive(id){
    var el = id && document.getElementById(id);
    if (!el) return;
    el.classList.remove('flx-arrive'); void el.offsetWidth; el.classList.add('flx-arrive');
    setTimeout(function(){ el.classList.remove('flx-arrive'); }, 900);
  }

  document.addEventListener('click', function(e){
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a || a.target || a.hasAttribute('download')) return;
    var url = new URL(a.href, location.href);
    if (url.origin !== location.origin) return;
    if (url.pathname === location.pathname) { if (url.hash) arrive(decodeURIComponent(url.hash.slice(1))); return; }
    if (vt) return; // le navigateur anime tout seul
    e.preventDefault();
    html.classList.add('flx-leave');
    setTimeout(function(){ location.href = url.href; }, 230);
  });
})();
