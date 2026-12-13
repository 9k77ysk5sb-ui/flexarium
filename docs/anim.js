// Flexarium : cinématique de changement de menu (rideau orange et bleu nuit, logo, nom, destination)
(function(){
  // Anti-clickjacking : le site refuse d'être affiché dans le cadre d'un autre site.
  if (window.top !== window.self) { document.documentElement.style.display = 'none'; try { window.top.location = window.self.location.href } catch (e) {} return }
  var calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var html = document.documentElement, KEY = 'flx-cine';
  var NOMS = {'index.html':'Accueil','':'Accueil','connexion.html':'Mon compte','staff.html':'Espace staff'};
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
    setTimeout(function(){ cine.className = 'flx-cine'; busy = false; }, 800);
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
      // On garde le rideau fermé tant que le compte n'est pas chargé, pour ne pas voir la page changer en dessous.
      var attendre = function(){
        var A = window.FlxAuth;
        var pret = A && A.ready ? A.ready : new Promise(function(r){ addEventListener('flx-auth', function(){ (window.FlxAuth.ready||Promise.resolve()).then(r); }, {once:true}); });
        Promise.race([pret, new Promise(function(r){ setTimeout(r, 4000); })]).then(function(){ setTimeout(sortie, 350); });
      };
      attendre();
    }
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
    if (memePage) return; // même page : défilement doux normal, pas de rideau
    if (!/\.html$|\/$/.test(url.pathname)) return;
    e.preventDefault();
    var n = NOMS[fichier] || (a.querySelector('b') ? a.querySelector('b').textContent : a.textContent.trim());
    jouer(n, function(){
      try { sessionStorage.setItem(KEY, n); } catch(err){}
      location.href = url.href;
    });
  });
})();
