const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const chapters = [...document.querySelectorAll('[data-chapter]')];
const palette = {
  frozen: [126, 201, 229],
  crack: [169, 231, 255],
  spice: [188, 147, 94],
  fire: [255, 100, 31],
  grill: [237, 127, 47],
  discover: [202, 165, 91],
  showdown: [255, 110, 37],
  gold: [216, 172, 84]
};
let currentScene = 'frozen';
let rafQueued = false;
let activeChapter = '01';
let pointer = { x: 0, y: 0 };
let canvasFrame = 0;

const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const mix = (a, b, t) => a + (b - a) * t;

function viewportProgress(element) {
  const rect = element.getBoundingClientRect();
  const span = rect.height + window.innerHeight;
  return clamp((window.innerHeight - rect.top) / Math.max(1, span));
}

function setupReveal() {
  const revealElements = [...document.querySelectorAll('.reveal')];
  if (!('IntersectionObserver' in window) || reduceMotion.matches) {
    revealElements.forEach((element) => element.classList.add('is-revealed'));
    return;
  }
  document.documentElement.classList.add('motion-ready');
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-revealed');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' });
  revealElements.forEach((element) => observer.observe(element));
}

function updateJourney() {
  if (!chapters.length) return;
  const viewportCenter = window.innerHeight * 0.52;
  let closest = chapters[0];
  let closestDistance = Infinity;
  for (const chapter of chapters) {
    const rect = chapter.getBoundingClientRect();
    const distance = rect.top <= viewportCenter && rect.bottom >= viewportCenter
      ? 0
      : Math.min(Math.abs(rect.top - viewportCenter), Math.abs(rect.bottom - viewportCenter));
    if (distance < closestDistance) {
      closestDistance = distance;
      closest = chapter;
    }
  }

  const nextChapter = closest.dataset.chapter || '01';
  if (nextChapter !== activeChapter) {
    activeChapter = nextChapter;
    const scene = closest.dataset.scene || 'frozen';
    currentScene = scene;
    document.body.dataset.scene = scene;
    document.dispatchEvent(new CustomEvent('smat:scene', { detail: { chapter: nextChapter, scene } }));
  }

  const chapterNode = document.getElementById('journey-current');
  if (chapterNode) chapterNode.textContent = activeChapter;
  const stepLinks = [...document.querySelectorAll('.journey-steps a')];
  stepLinks.forEach((link) => {
    const isActive = link.dataset.step === activeChapter;
    link.classList.toggle('active', isActive);
    if (isActive) link.setAttribute('aria-current', 'step');
    else link.removeAttribute('aria-current');
  });

  const total = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  const overall = clamp(window.scrollY / total);
  const fill = document.getElementById('journey-fill');
  if (fill) {
    if (window.matchMedia('(max-width: 800px)').matches) {
      fill.style.width = `${Math.max(12.5, overall * 100)}%`;
      fill.style.height = '1px';
    } else {
      fill.style.height = `${Math.max(12.5, overall * 100)}%`;
      fill.style.width = '1px';
    }
  }
  document.documentElement.style.setProperty('--journey-progress', overall.toFixed(4));
  document.querySelector('.site-header')?.classList.toggle('scrolled', window.scrollY > 30);
}

function updateScrollArt() {
  if (reduceMotion.matches) return;
  for (const chapter of chapters) {
    const progress = viewportProgress(chapter);
    if (chapter.id === 'origin') {
      const pack = chapter.querySelector('[data-scroll-art="pack"]');
      if (pack) {
        const rotateY = -19 + progress * 23 + pointer.x * 5;
        const rotateX = 2 - progress * 5 + pointer.y * -4;
        const translateY = Math.sin(progress * Math.PI) * -8 + pointer.y * 7;
        const scale = .94 + Math.sin(progress * Math.PI) * .045;
        pack.style.transform = `translate3d(${pointer.x * 7}px, ${translateY}px, 0) rotateY(${rotateY}deg) rotateX(${rotateX}deg) rotateZ(${-1 + pointer.x * .7}deg) scale(${scale})`;
      }
    }
    if (chapter.id === 'ice-break') {
      const burst = clamp((progress - .18) / .72);
      chapter.querySelectorAll('.ice-shard').forEach((shard) => {
        const x = Number(shard.dataset.x || 0) * burst;
        const y = Number(shard.dataset.y || 0) * burst;
        const spin = (Number(shard.dataset.x || 0) * .045) * burst;
        shard.style.transform = `translate3d(${x}px, ${y}px, 0) rotate(${spin}deg) scale(${1 - burst * .16})`;
        shard.style.opacity = String(1 - burst * .58);
      });
      const core = chapter.querySelector('.fracture-core');
      if (core) core.style.transform = `rotate(${-5 + burst * 4}deg) rotateY(${-13 + burst * 20}deg) scale(${1 - burst * .09})`;
    }
    if (chapter.id === 'marinate') {
      const scene = chapter.querySelector('.lab-scene');
      if (scene) scene.style.setProperty('--lab-progress', progress.toFixed(3));
      const center = chapter.querySelector('.lab-center');
      if (center) center.style.transform = `rotate(${-7 + progress * 9}deg) translateY(${Math.sin(progress * Math.PI) * -9}px)`;
    }
    if (chapter.id === 'fire') {
      const grill = chapter.querySelector('[data-scroll-art="grill"]');
      if (grill) grill.style.transform = `translate3d(0, ${Math.max(0, 1 - progress) * 48}px, 0)`;
      const glow = chapter.querySelector('.grill-glow');
      if (glow) glow.style.opacity = String(.56 + progress * .36);
    }
    if (chapter.id === 'alfaham') {
      const image = chapter.querySelector('.alfaham-plate img');
      if (image) image.style.transform = `scale(${.98 + Math.sin(progress * Math.PI) * .045}) translate3d(${pointer.x * 5}px, ${pointer.y * 4}px, 0)`;
    }
    if (chapter.id === 'showdown') {
      const art = chapter.querySelector('[data-scroll-art="showdown"]');
      if (art) art.style.setProperty('--showdown-progress', progress.toFixed(3));
      const photo = chapter.querySelector('.showdown-photo');
      if (photo) photo.style.transform = `rotateY(${-11 + progress * 17 + pointer.x * 4}deg) rotateZ(${-1.5 + progress * 2}deg) scale(${.95 + progress * .06})`;
    }
  }
}

function requestScrollUpdate() {
  if (rafQueued) return;
  rafQueued = true;
  requestAnimationFrame(() => {
    rafQueued = false;
    updateJourney();
    updateScrollArt();
  });
}

function pointerTilt() {
  document.querySelectorAll('[data-pointer-art]').forEach((element) => {
    element.addEventListener('pointermove', (event) => {
      if (event.pointerType !== 'mouse' || reduceMotion.matches) return;
      const rect = element.getBoundingClientRect();
      pointer.x = clamp((event.clientX - rect.left) / rect.width * 2 - 1, -1, 1);
      pointer.y = clamp((event.clientY - rect.top) / rect.height * 2 - 1, -1, 1);
      requestScrollUpdate();
    });
    element.addEventListener('pointerleave', () => {
      pointer = { x: 0, y: 0 };
      requestScrollUpdate();
    });
  });
}

function setupAtmosphere() {
  const canvas = document.getElementById('atmosphere');
  const ctx = canvas?.getContext('2d', { alpha: true });
  if (!canvas || !ctx || reduceMotion.matches) return;
  let width = 0;
  let height = 0;
  let dpr = 1;
  let lastTime = 0;
  const particleCount = Math.min(58, Math.max(25, Math.round(window.innerWidth / 21)));
  const particles = Array.from({ length: particleCount }, (_, index) => ({
    x: Math.random(),
    y: Math.random(),
    radius: .7 + Math.random() * 1.8,
    speed: .035 + Math.random() * .12,
    drift: (Math.random() - .5) * .09,
    phase: Math.random() * Math.PI * 2,
    spark: index % 5 === 0
  }));
  let color = [...palette[currentScene]];

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function draw(time) {
    if (document.hidden || reduceMotion.matches) {
      lastTime = 0;
      return;
    }
    const dt = Math.min(36, time - (lastTime || time));
    lastTime = time;
    ctx.clearRect(0, 0, width, height);
    const target = palette[currentScene] || palette.frozen;
    color = color.map((component, i) => mix(component, target[i], .035));
    const [r, g, b] = color.map(Math.round);
    const warm = ['fire', 'grill', 'showdown', 'gold'].includes(currentScene);
    for (const particle of particles) {
      const movement = particle.speed * dt / 16;
      particle.phase += .008 * dt;
      particle.y += (warm ? -movement : movement * .42) / Math.max(700, height);
      particle.x += (particle.drift + Math.sin(particle.phase) * .012) * dt / 16000;
      if (particle.y < -.025) { particle.y = 1.03; particle.x = Math.random(); }
      if (particle.y > 1.03) { particle.y = -.02; particle.x = Math.random(); }
      if (particle.x < -.02) particle.x = 1.02;
      if (particle.x > 1.02) particle.x = -.02;
      const alpha = particle.spark ? .55 : .23;
      ctx.beginPath();
      ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`;
      ctx.shadowColor = `rgba(${r},${g},${b},${particle.spark ? .48 : .12})`;
      ctx.shadowBlur = particle.spark ? 10 : 3;
      ctx.arc(particle.x * width, particle.y * height, particle.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    canvasFrame = requestAnimationFrame(draw);
  }
  resize();
  window.addEventListener('resize', resize, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || reduceMotion.matches) cancelAnimationFrame(canvasFrame);
    else canvasFrame = requestAnimationFrame(draw);
  });
  canvasFrame = requestAnimationFrame(draw);
}

export function initCinematic() {
  setupReveal();
  pointerTilt();
  setupAtmosphere();
  window.addEventListener('scroll', requestScrollUpdate, { passive: true });
  window.addEventListener('resize', requestScrollUpdate, { passive: true });
  document.addEventListener('smat:scene', (event) => {
    currentScene = event.detail?.scene || currentScene;
  });
  reduceMotion.addEventListener?.('change', () => {
    if (reduceMotion.matches) {
      cancelAnimationFrame(canvasFrame);
      const canvas = document.getElementById('atmosphere');
      if (canvas) canvas.style.display = 'none';
      document.documentElement.classList.remove('motion-ready');
      document.querySelectorAll('.reveal').forEach((element) => element.classList.add('is-revealed'));
    } else {
      const canvas = document.getElementById('atmosphere');
      if (canvas) canvas.style.display = '';
      setupAtmosphere();
      document.documentElement.classList.add('motion-ready');
    }
    requestScrollUpdate();
  });
  requestScrollUpdate();
}
