// Flexarium : cinématique de changement de menu (rideau orange et bleu nuit, logo, nom, destination)
(function(){
  var calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var html = document.documentElement, KEY = 'flx-cine';
  var NOMS = {'index.html':'Accueil','':'Accueil','connexion.html':'Mon compte','staff.html':'Espace staff',
    '#accueil':'Accueil','#serveur':'Le serveur','#rejoindre':'Rejoindre','#comptes':'Comptes'};
  var arrivee = null;
  try { arrivee = sessionStorage.getItem(KEY); sessionStorage.removeItem(KEY); } catch(e){}
  if (arrivee && !calme) html.classList.add('flx-cover');

  var cine, dest, busy = false;
  function build(){
    cine = document.createElement('div');
    cine.className = 'flx-cine'; cine.setAttribute('aria-hidden','true');
    var mot = 'FLEXARIUM'.split('').map(function(c,i){ return '<span style="--i:'+i+'">'+c+'</span>'; }).join('');
    cine.innerHTML = '<div class="flx-cv flx-cv1"></div><div class="flx-cv flx-cv2"></div>'+
      '<div class="flx-ct"><div class="flx-mark"><svg viewBox="0 0 120 120"><circle class="ring2" cx="60" cy="60" r="58"/>'+
      '<circle class="ring" cx="60" cy="60" r="58" transform="rotate(-90 60 60)"/></svg><img src="logo.png" alt=""></div>'+
      '<div class="flx-cw">'+mot+'</div><div class="flx-dest"></div></div>';
    document.body.appendChild(cine);
    dest = cine.querySelector('.flx-dest');
  }
  function sortie(){
    cine.className = 'flx-cine out';
    setTimeout(function(){ cine.className = 'flx-cine'; busy = false; entree(); }, 800);
  }
  function entree(){
    var m = document.querySelector('main, .card, .layout:not([hidden]) main, .hero .inner');
    if (!m) return;
    m.classList.remove('flx-enter'); void m.offsetWidth; m.classList.add('flx-enter');
    setTimeout(function(){ m.classList.remove('flx-enter'); }, 1400);
  }
  function jouer(nom, action){
    if (busy) return; busy = true;
    dest.textContent = nom || '';
    cine.className = 'flx-cine'; void cine.offsetWidth; cine.className = 'flx-cine in';
    setTimeout(action, 1450);
  }

  document.addEventListener('DOMContentLoaded', function(){
    build();
    if (arrivee && !calme) {
      dest.textContent = arrivee; cine.className = 'flx-cine hold';
      html.classList.remove('flx-cover');
      setTimeout(sortie, 250);
    } else if (!calme) { entree(); }
  });
  addEventListener('pageshow', function(e){ if (e.persisted && cine) { cine.className = 'flx-cine'; busy = false; } });

  document.addEventListener('click', function(e){
    if (calme || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a || a.target || a.hasAttribute('download') || !cine) return;
    var url = new URL(a.href, location.href);
    if (url.origin !== location.origin) return;
    var fichier = url.pathname.split('/').pop();
    var memePage = url.pathname === location.pathname || (fichier === '' && /\/index\.html$/.test(location.pathname)) || (fichier === 'index.html' && /\/$/.test(location.pathname));
    if (memePage) {
      if (!url.hash) return;
      var cible = document.getElementById(decodeURIComponent(url.hash.slice(1)));
      if (!cible || !a.closest('nav, .menu, header')) return;
      e.preventDefault();
      var nom = NOMS[url.hash] || a.querySelector('b')?.textContent || a.textContent.trim();
      jouer(nom, function(){
        cible.scrollIntoView({behavior:'instant', block:'start'});
        history.replaceState(null, '', url.hash);
        setTimeout(sortie, 120);
      });
      return;
    }
    if (!/\.html$|\/$/.test(url.pathname)) return;
    e.preventDefault();
    var n = NOMS[fichier] || (a.querySelector('b') ? a.querySelector('b').textContent : a.textContent.trim());
    jouer(n, function(){
      try { sessionStorage.setItem(KEY, n); } catch(err){}
      location.href = url.href;
    });
  });
})();
