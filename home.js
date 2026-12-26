// The Home button every game shares. It goes back to the AI-CADE library, because a game
// opened from an iPhone Home Screen icon has no browser back button.
//
// To use it, put this line right before </body> in games/<name>.html:
//   <script src="../home.js"></script>
//
// Pages that scroll get a slim strip above the game, so the button never covers anything.
// Full-screen games (body has overflow:hidden) get a floating button in the top left corner.
// A full-screen game can adjust it with CSS variables on :root: --home-top and --home-left move
// it (measured from the safe area), and --home-display:none hides it for a while.
(() => {
  const root = document.documentElement;
  const library = new URL('index.html', document.currentScript.src).href;
  const floating = getComputedStyle(document.body).overflowY === 'hidden';

  const host = document.createElement('div');
  host.id = 'aicade-home';
  // The button lives in a shadow root so a game's own styles can't change how it looks.
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `<style>
:host{all:initial!important;display:var(--home-display,block)!important;-webkit-tap-highlight-color:transparent!important}
:host(.float){position:fixed!important;z-index:2147483000!important;
  top:calc(env(safe-area-inset-top,0px) + var(--home-top,10px))!important;
  left:calc(env(safe-area-inset-left,0px) + var(--home-left,10px))!important}
:host(.strip){box-sizing:border-box!important;position:relative!important;z-index:2!important;
  margin:var(--strip-margin,0)!important;
  padding:calc(max(0px,env(safe-area-inset-top,0px) - var(--strip-inset,0px)) + 8px) 12px 6px max(12px,env(safe-area-inset-left,0px))!important}
a{box-sizing:border-box;display:grid;place-items:center;width:44px;height:44px;border-radius:50%;
  background:rgba(18,0,43,.82);border:2px solid #00f0ff;color:#fff;
  touch-action:manipulation;-webkit-touch-callout:none;-webkit-user-select:none;user-select:none}
a:active{background:#00f0ff;color:#12002b}
a:focus-visible{outline:3px solid #fff;outline-offset:2px}
svg{width:22px;height:22px;display:block;pointer-events:none}
</style><a aria-label="Home: back to AI-CADE" draggable="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v10h13V10"/><path d="M10 20v-6h4v6"/></svg></a>`;
  shadow.querySelector('a').href = library;
  host.className = floating ? 'float' : 'strip';

  // Taps and keys on the button stay here, so the game underneath never reacts to them.
  for (const type of ['pointerdown', 'pointerup', 'pointermove', 'mousedown', 'mouseup', 'touchstart',
    'touchmove', 'touchend', 'click', 'keydown', 'keyup']) {
    host.addEventListener(type, e => e.stopPropagation(), { passive: true });
  }

  if (floating) {
    document.body.append(host);
    return;
  }

  // The strip sits just above the page, since a game's animation can spill over it, but below
  // pop-ups. It spans the page edge to edge, whatever padding the game gives its page. Some games
  // already leave room for the notch on <html>, so that part isn't added twice.
  const fit = () => {
    const page = getComputedStyle(document.body);
    host.style.setProperty('--strip-margin', `-${page.paddingTop} -${page.paddingRight} 0 -${page.paddingLeft}`);
    host.style.setProperty('--strip-inset', getComputedStyle(root).paddingTop);
  };
  document.body.prepend(host);
  fit();
  addEventListener('resize', fit);
})();
