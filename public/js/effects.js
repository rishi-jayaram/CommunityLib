/**
 * Lightweight editorial motion and UI utilities using vanilla HTML/CSS/JS.
 * Includes scroll reveals, toast notifications, and skeleton loaders.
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

function initScrollReveal() {
  const selector = '.wa-hero, .wa-page-hero, .profile-card, .wa-step, .wa-cta-card, .container-page > .card, .book-grid > .card';
  const targets = [...document.querySelectorAll(selector)];
  if (!targets.length) return;
  if (reduceMotion() || !('IntersectionObserver' in window)) {
    targets.forEach((target) => target.classList.add('is-visible'));
    return;
  }

  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-visible');
      observer.unobserve(entry.target);
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -36px 0px' });

  let nextIndex = 0;
  const reveal = (target) => {
    if (target.classList.contains('motion-reveal')) return;
    target.classList.add('motion-reveal');
    const delay = nextIndex % 4;
    if (delay) target.dataset.motionDelay = String(delay);
    nextIndex += 1;
    observer.observe(target);
  };

  targets.forEach(reveal);

  // Catalog cards are rendered after the API response; reveal them as they arrive.
  const grid = document.getElementById('booksGrid');
  if (grid) {
    const mutations = new MutationObserver(() => {
      grid.querySelectorAll('.card').forEach(reveal);
    });
    mutations.observe(grid, { childList: true });
  }
}

function initSplitText() {
  const headings = document.querySelectorAll('.wa-hero .wa-display, .wa-page-hero h1.wa-h2');
  if (!headings.length) return;

  const reduced = reduceMotion();
  const canObserve = 'IntersectionObserver' in window && !reduced;
  const reveal = canObserve ? new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('split-text--visible');
      reveal.unobserve(entry.target);
    });
  }, { threshold: 0.1, rootMargin: '-100px' }) : null;

  headings.forEach((heading) => {
    const text = heading.textContent || '';
    heading.setAttribute('aria-label', text);
    heading.classList.add('split-text');
    heading.replaceChildren();

    Array.from(text).forEach((character, index) => {
      const char = document.createElement('span');
      const inner = document.createElement('span');
      char.className = 'split-text__char';
      char.setAttribute('aria-hidden', 'true');
      char.style.setProperty('--split-delay', `${index * 50}ms`);
      inner.className = 'split-text__inner';
      inner.textContent = character;
      char.appendChild(inner);
      heading.appendChild(char);
    });

    if (!canObserve) {
      heading.classList.add('split-text--reduced');
      heading.classList.add('split-text--visible');
    } else {
      reveal.observe(heading);
    }
  });
}

function initScrollWordReveal() {
  const targets = document.querySelectorAll(
    '.wa-purple-band h2, .wa-purple-band .wa-band-sub'
  );
  if (!targets.length) return;

  const elements = [];
  const reduced = reduceMotion();
  targets.forEach((element) => {
    const text = (element.textContent || '').replace(/\s+/g, ' ').trim();
    if (!text) return;

    element.setAttribute('aria-label', text);
    element.classList.add('scroll-word-reveal');
    element.replaceChildren();
    const words = [];
    text.split(/(\s+)/).filter(Boolean).forEach((part) => {
      if (/^\s+$/.test(part)) {
        element.appendChild(document.createTextNode(part));
        return;
      }

      const word = document.createElement('span');
      word.className = 'scroll-word-reveal__word';
      word.setAttribute('aria-hidden', 'true');
      word.textContent = part;
      element.appendChild(word);
      words.push(word);
    });
    elements.push({ element, words });
  });

  if (reduced) {
    elements.forEach(({ words }) => {
      words.forEach((word) => {
        word.style.setProperty('--word-opacity', '1');
        word.style.setProperty('--word-blur', '0px');
        word.style.setProperty('--word-rotation', '0deg');
      });
    });
    return;
  }

  let raf = 0;
  const update = () => {
    raf = 0;
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
    const startAt = viewportHeight * 0.9;
    const distance = Math.max(viewportHeight * 0.65, 1);

    elements.forEach(({ element, words }) => {
      const overallProgress = Math.max(0, Math.min(1, (startAt - element.getBoundingClientRect().top) / distance));
      const totalDuration = 0.8 + Math.max(0, words.length - 1) * 0.05;
      const elapsed = overallProgress * totalDuration;

      words.forEach((word, index) => {
        const progress = Math.max(0, Math.min(1, (elapsed - index * 0.05) / 0.8));
        word.style.setProperty('--word-opacity', String(0.1 + progress * 0.9));
        word.style.setProperty('--word-blur', `${(1 - progress) * 4}px`);
        word.style.setProperty('--word-rotation', `${(1 - progress) * 3}deg`);
      });
    });
  };

  const scheduleUpdate = () => {
    if (!raf) raf = requestAnimationFrame(update);
  };
  window.addEventListener('scroll', scheduleUpdate, { passive: true });
  window.addEventListener('resize', scheduleUpdate, { passive: true });
  update();
}

function initScrambledText() {
  const headings = document.querySelectorAll('.wa-hero-copy .wa-h2');
  if (!headings.length) return;

  const config = {
    radius: 120,
    strength: 1.1,
    trail: 1.4,
    duration: 1.4,
    speed: 0.4,
    scrambleChars: '░▒',
  };
  const reduced = reduceMotion();
  const randomGlyph = () => config.scrambleChars[Math.floor(Math.random() * config.scrambleChars.length)];

  headings.forEach((heading) => {
    const text = (heading.textContent || '').replace(/\s+/g, ' ').trim();
    const chars = [];
    heading.setAttribute('aria-label', text);
    heading.classList.add('scrambled-text');
    heading.style.setProperty('--scramble-trail', `${config.trail * 100}ms`);
    heading.replaceChildren();

    const sentenceLines = text === 'A shared library for readers in every neighborhood.'
      ? ['A shared library for', 'readers in every neighborhood.']
      : [text];
    sentenceLines.forEach((lineText, lineIndex) => {
      if (lineIndex) heading.appendChild(document.createTextNode(' '));
      const line = document.createElement('span');
      line.className = 'scrambled-text__line';
      line.setAttribute('aria-hidden', 'true');
      lineText.split(/(\s+)/).filter(Boolean).forEach((part) => {
        if (/^\s+$/.test(part)) {
          line.appendChild(document.createTextNode(part));
          return;
        }
        const word = document.createElement('span');
        word.className = 'scrambled-text__word';
        Array.from(part).forEach((character) => {
          const wrapper = document.createElement('span');
          const glyph = document.createElement('span');
          wrapper.className = 'scrambled-text__char';
          glyph.className = 'scrambled-text__glyph';
          glyph.textContent = character;
          wrapper.appendChild(glyph);
          word.appendChild(wrapper);
          chars.push({ wrapper, glyph, original: character, lastScramble: 0, restoreTimer: 0 });
        });
        line.appendChild(word);
      });
      heading.appendChild(line);
    });

    if (reduced) return;

    const intro = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        intro.unobserve(heading);
        const stagger = chars.length ? (config.duration * 1000) / chars.length : 0;
        chars.forEach((item, index) => {
          window.setTimeout(() => {
            item.glyph.textContent = randomGlyph();
            window.setTimeout(() => {
              item.glyph.textContent = item.original;
            }, Math.min(140, config.speed * 200));
          }, index * stagger);
        });
      });
    }, { threshold: 0.1, rootMargin: '-100px' });
    intro.observe(heading);

    let pointer = null;
    let frame = 0;
    const updateLift = () => {
      frame = 0;
      if (!pointer) return;
      let nearestIndex = 0;
      let nearestDistance = Infinity;
      chars.forEach((item, index) => {
        const rect = item.wrapper.getBoundingClientRect();
        const distance = Math.hypot(
          rect.left + rect.width / 2 - pointer.x,
          rect.top + rect.height / 2 - pointer.y
        );
        if (distance < nearestDistance) {
          nearestDistance = distance;
          nearestIndex = index;
        }
      });
      chars.forEach((item, index) => {
        const rect = item.wrapper.getBoundingClientRect();
        const dx = rect.left + rect.width / 2 - pointer.x;
        const dy = rect.top + rect.height / 2 - pointer.y;
        const distance = Math.hypot(dx, dy);
        const proximity = Math.max(0, 1 - distance / config.radius);
        const lift = proximity * config.strength * 18;
        item.wrapper.style.setProperty('--scramble-lift', `${(-lift).toFixed(1)}px`);
        item.wrapper.style.setProperty('--scramble-scale', String(1 + proximity * 0.045));
        item.wrapper.style.setProperty(
          '--scramble-delay',
          `${Math.abs(index - nearestIndex) * config.trail * 12}ms`
        );

        const now = performance.now();
        if (proximity > 0.12 && now - item.lastScramble >= config.speed * 1000) {
          item.lastScramble = now;
          item.glyph.textContent = randomGlyph();
          window.clearTimeout(item.restoreTimer);
          item.restoreTimer = window.setTimeout(() => {
            item.glyph.textContent = item.original;
          }, 120);
        }
      });
    };

    heading.addEventListener('pointermove', (event) => {
      pointer = { x: event.clientX, y: event.clientY };
      if (!frame) frame = requestAnimationFrame(updateLift);
    }, { passive: true });
    heading.addEventListener('pointerleave', () => {
      pointer = null;
      chars.forEach((item) => {
        item.wrapper.style.setProperty('--scramble-lift', '0px');
        item.wrapper.style.setProperty('--scramble-scale', '1');
        item.wrapper.style.setProperty('--scramble-delay', '0ms');
      });
    }, { passive: true });

    // clickBurst: briefly scramble and lift nearby glyphs from the click point.
    heading.addEventListener('pointerdown', (event) => {
      chars.forEach((item) => {
        const rect = item.wrapper.getBoundingClientRect();
        const distance = Math.hypot(rect.left + rect.width / 2 - event.clientX, rect.top + rect.height / 2 - event.clientY);
        if (distance > config.radius) return;
        const proximity = 1 - distance / config.radius;
        item.glyph.textContent = randomGlyph();
        item.wrapper.style.setProperty('--scramble-lift', `${(-proximity * config.strength * 24).toFixed(1)}px`);
        item.wrapper.style.setProperty('--scramble-scale', String(1 + proximity * 0.08));
        item.wrapper.style.setProperty('--scramble-delay', `${distance * config.trail * 0.35}ms`);
        window.clearTimeout(item.restoreTimer);
        item.restoreTimer = window.setTimeout(() => {
          item.glyph.textContent = item.original;
          if (!pointer) {
            item.wrapper.style.setProperty('--scramble-lift', '0px');
            item.wrapper.style.setProperty('--scramble-scale', '1');
          }
        }, 220);
      });
    });
  });
}

function initEffects() {
  initScrollReveal();
  initSplitText();
  initScrollWordReveal();
  initScrambledText();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initEffects);
} else {
  initEffects();
}
