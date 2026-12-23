/**
 * React Bits-inspired UI effects adapted to vanilla HTML/CSS/JS (no React build step).
 * Effects adapted: Aurora, SpotlightCard, StarBorder/ShineBorder, GradientText,
 * ClickSpark, Noise, BlurText reveal — plus toast notifications and skeleton loaders.
 */

const reduceMotion = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/**
 * Bottom-right toast stack (replaces distracting auto-hiding banners for quick actions).
 */
export function showToast(message, type = 'success') {
  let stack = document.getElementById('rbToastStack');
  if (!stack) {
    stack = document.createElement('div');
    stack.id = 'rbToastStack';
    stack.className = 'rb-toast-stack';
    stack.setAttribute('aria-live', 'polite');
    document.body.appendChild(stack);
  }

  const toast = document.createElement('div');
  toast.className = `rb-toast rb-toast--${type}`;
  toast.innerHTML = `
    <span class="rb-toast__icon" aria-hidden="true">${type === 'error' ? '!' : type === 'info' ? 'i' : 'OK'}</span>
    <span class="rb-toast__text"></span>
    <button type="button" class="rb-toast__close" aria-label="Dismiss">Close</button>
  `;
  toast.querySelector('.rb-toast__text').textContent = message;
  stack.appendChild(toast);

  const dismiss = () => {
    toast.classList.add('rb-toast--leaving');
    setTimeout(() => toast.remove(), 260);
  };
  toast.querySelector('.rb-toast__close').addEventListener('click', dismiss);
  setTimeout(dismiss, 3600);
}

/**
 * Shimmer skeleton cards shown while the catalog is loading.
 */
export function showSkeletons(container, count = 6) {
  if (!container) return;
  container.innerHTML = Array.from({ length: count })
    .map(
      () => `
        <div class="card rb-skeleton-card" aria-hidden="true">
          <div class="rb-skeleton rb-skeleton--cover"></div>
          <div class="p-4 space-y-3">
            <div class="rb-skeleton rb-skeleton--title"></div>
            <div class="rb-skeleton rb-skeleton--line"></div>
            <div class="rb-skeleton rb-skeleton--line short"></div>
          </div>
          <div class="rb-skeleton rb-skeleton--footer"></div>
        </div>
      `
    )
    .join('');
}

function initAuroraParallax() {
  if (reduceMotion()) return;
  let raf = 0;
  let px = 0;
  let py = 0;
  window.addEventListener(
    'pointermove',
    (event) => {
      px = (event.clientX / window.innerWidth - 0.5) * 22;
      py = (event.clientY / window.innerHeight - 0.5) * 16;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        document.documentElement.style.setProperty('--rb-aurora-x', `${px.toFixed(1)}px`);
        document.documentElement.style.setProperty('--rb-aurora-y', `${py.toFixed(1)}px`);
        raf = 0;
      });
    },
    { passive: true }
  );
}

/**
 * SpotlightCard: mouse-follow radial glow + masked border highlight on .card elements.
 */
function initSpotlight() {
  const interactiveSelector = '.card, .kpi-card, .demo-card';
  let raf = 0;
  let pending = null;

  const paint = () => {
    raf = 0;
    if (!pending) return;
    const { el, x, y } = pending;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${(x - rect.left).toFixed(1)}px`);
    el.style.setProperty('--my', `${(y - rect.top).toFixed(1)}px`);
    pending = null;
  };

  document.addEventListener(
    'pointermove',
    (event) => {
      const el = event.target instanceof Element ? event.target.closest(interactiveSelector) : null;
      if (!el || reduceMotion()) return;
      pending = { el, x: event.clientX, y: event.clientY };
      if (!raf) raf = requestAnimationFrame(paint);
    },
    { passive: true }
  );
}

/**
 * ClickSpark: subtle particle burst on primary interactions.
 */
function initClickSpark() {
  if (reduceMotion()) return;
  let layer = null;

  document.addEventListener('pointerdown', (event) => {
    const target = event.target instanceof Element ? event.target.closest('.btn, .filter-pill, .tab-btn') : null;
    if (!target || target.disabled) return;
    if (!layer) {
      layer = document.createElement('div');
      layer.className = 'rb-spark-layer';
      layer.setAttribute('aria-hidden', 'true');
      document.body.appendChild(layer);
    }

    const count = 6;
    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.35;
      const dist = 18 + Math.random() * 16;
      const spark = document.createElement('span');
      spark.className = 'rb-spark';
      spark.style.left = `${event.clientX}px`;
      spark.style.top = `${event.clientY}px`;
      spark.style.setProperty('--dx', `${(Math.cos(angle) * dist).toFixed(1)}px`);
      spark.style.setProperty('--dy', `${(Math.sin(angle) * dist).toFixed(1)}px`);
      layer.appendChild(spark);
      setTimeout(() => spark.remove(), 520);
    }
  });
}

function initEffects() {
  initAuroraParallax();
  initSpotlight();
  initClickSpark();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initEffects);
} else {
  initEffects();
}
