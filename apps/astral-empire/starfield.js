/**
 * Astral Empire — Static Cross-Flare Starfield Canvas.
 * Renders once on load and on debounced resize to keep GPU usage at 0% while idle.
 */
(function () {
  'use strict';

  const canvas = document.getElementById('starCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const STAR_HUES = [
    [255, 255, 255],
    [219, 234, 254],
    [186, 230, 253],
    [224, 231, 255]
  ];

  let resizeTimer = null;
  let lastWidth = 0;
  let lastHeight = 0;
  let lastDpr = 0;

  function makeStar(width, height) {
    const color = STAR_HUES[Math.floor(Math.random() * STAR_HUES.length)];
    return {
      x: Math.random() * width,
      y: Math.random() * height,
      r: Math.random() * 1.9 + 0.45,
      flareSize: Math.random() * 7 + 3.5,
      alpha: Math.random() * 0.6 + 0.25,
      rotation: Math.random() * Math.PI * 2,
      color
    };
  }

  function renderStarfield() {
    const width = Math.max(1, Math.round(canvas.clientWidth || window.innerWidth));
    const height = Math.max(1, Math.round(canvas.clientHeight || window.innerHeight));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    if (width === lastWidth && height === lastHeight && dpr === lastDpr) return;
    lastWidth = width;
    lastHeight = height;
    lastDpr = dpr;

    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const starCount = Math.max(48, Math.min(130, Math.floor((width * 0.035) + (height * 0.035))));
    for (let i = 0; i < starCount; i++) {
      const s = makeStar(width, height);
      const [r, g, b] = s.color;

      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rotation);

      // Core star dot
      ctx.beginPath();
      ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${s.alpha})`;
      ctx.arc(0, 0, s.r, 0, Math.PI * 2);
      ctx.fill();

      // Subtle 4-point cross lens flare
      ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${s.alpha * 0.48})`;
      ctx.lineWidth = 0.6;

      ctx.beginPath();
      ctx.moveTo(-s.flareSize, 0);
      ctx.lineTo(s.flareSize, 0);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, -s.flareSize);
      ctx.lineTo(0, s.flareSize);
      ctx.stroke();

      ctx.restore();
    }
  }

  function scheduleResize() {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(renderStarfield, 60);
  }

  window.addEventListener('resize', scheduleResize);
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(scheduleResize);
    ro.observe(canvas);
  }

  renderStarfield();
})();
