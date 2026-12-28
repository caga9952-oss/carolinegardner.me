/* Embedded report reader: continuous scroll, lazy page rendering,
   and a collapsible table of contents built from the PDF's own outline. */
import * as pdfjsLib from './pdfjs/pdf.min.mjs';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('./pdfjs/pdf.worker.min.mjs', import.meta.url).href;

const root = document.getElementById('reader');
if (root) {
  const url = root.dataset.pdf;
  const pagesEl = root.querySelector('.reader__pages');
  const tocEl = root.querySelector('.reader__toc');
  const statusEl = root.querySelector('.reader__status');
  const pageInput = root.querySelector('#reader-page');
  const totalEl = root.querySelector('#reader-total');
  const prevBtn = root.querySelector('#reader-prev');
  const nextBtn = root.querySelector('#reader-next');
  const collapseBtn = root.querySelector('#reader-collapse');

  const DPR = Math.min(window.devicePixelRatio || 1, 2);
  const frames = [];
  let doc = null;
  let currentPage = 1;
  let railWidth = 0;

  const widthFor = () => Math.min(pagesEl.clientWidth - 48, 900);

  async function build() {
    try {
      doc = await pdfjsLib.getDocument({ url, cMapPacked: true }).promise;
    } catch (err) {
      statusEl.textContent = 'The report could not be loaded here. Use the download link above to open it.';
      return;
    }
    statusEl.remove();
    totalEl.textContent = String(doc.numPages);
    pageInput.max = String(doc.numPages);

    railWidth = widthFor();
    const first = await doc.getPage(1);
    const base = first.getViewport({ scale: 1 });
    const ratio = base.height / base.width;

    for (let n = 1; n <= doc.numPages; n += 1) {
      const frame = document.createElement('div');
      frame.className = 'reader__page reader__ph';
      frame.id = 'rpage-' + n;
      frame.dataset.page = String(n);
      frame.style.width = railWidth + 'px';
      frame.style.height = Math.round(railWidth * ratio) + 'px';
      pagesEl.appendChild(frame);
      frames.push(frame);
    }

    // Observe only once the placeholders have been laid out, otherwise every
    // frame reports as intersecting and the whole report renders at once.
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    const renderObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) { renderPage(Number(entry.target.dataset.page)); }
      });
    }, { root: pagesEl, rootMargin: '400px 0px' });
    frames.forEach((f) => renderObserver.observe(f));

    const spyObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          currentPage = Number(entry.target.dataset.page);
          if (document.activeElement !== pageInput) { pageInput.value = String(currentPage); }
        }
      });
    }, { root: pagesEl, rootMargin: '-45% 0px -50% 0px' });
    frames.forEach((f) => spyObserver.observe(f));

    buildToc();
  }

  const rendered = new Set();
  const rendering = new Set();
  const KEEP = 14;

  /* True when the frame is close enough to the visible area to be worth drawing.
     Guards against a burst of stale intersection callbacks. */
  function isNear(frame) {
    const view = pagesEl.getBoundingClientRect();
    const box = frame.getBoundingClientRect();
    const margin = Math.max(view.height, 600);
    return box.bottom > view.top - margin && box.top < view.bottom + margin;
  }

  /* Drawn pages hold a full-size bitmap each, so release the ones furthest away. */
  function trim(around) {
    if (rendered.size <= KEEP) { return; }
    const far = [...rendered].sort((a, b) => Math.abs(b - around) - Math.abs(a - around));
    for (const n of far.slice(0, rendered.size - KEEP)) {
      const frame = frames[n - 1];
      if (!frame || isNear(frame)) { continue; }
      frame.style.width = railWidth + 'px';
      frame.style.height = frame.getBoundingClientRect().height + 'px';
      frame.textContent = '';
      frame.classList.add('reader__ph');
      rendered.delete(n);
    }
  }

  async function renderPage(n) {
    if (rendered.has(n) || rendering.has(n)) { return; }
    if (!frames[n - 1] || !isNear(frames[n - 1])) { return; }
    rendering.add(n);
    try {
      const page = await doc.getPage(n);
      const frame = frames[n - 1];
      const scale = railWidth / page.getViewport({ scale: 1 }).width;
      const viewport = page.getViewport({ scale: scale * DPR });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', 'Report page ' + n);
      await page.render({ canvasContext: canvas.getContext('2d', { alpha: false }), viewport }).promise;
      frame.style.height = '';
      frame.classList.remove('reader__ph');
      frame.textContent = '';
      frame.appendChild(canvas);
      rendered.add(n);
      trim(n);
    } catch (err) {
      /* leave the placeholder in place if a single page fails */
    } finally {
      rendering.delete(n);
    }
  }

  function goTo(n) {
    const target = Math.min(Math.max(1, n), doc ? doc.numPages : 1);
    const frame = frames[target - 1];
    if (!frame) { return; }
    /* Jump instantly across a long gap: gliding past ninety pages would draw
       every one of them on the way. */
    const far = Math.abs(target - currentPage) > 2;
    const smooth = !far && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    pagesEl.scrollTo({
      top: frame.offsetTop - pagesEl.offsetTop - 12,
      behavior: smooth ? 'smooth' : 'auto'
    });
    currentPage = target;
    pageInput.value = String(target);
    window.setTimeout(() => renderPage(target), smooth ? 450 : 0);
  }

  /* ---- Table of contents ------------------------------------------------ */

  async function buildToc() {
    let outline = null;
    try { outline = await doc.getOutline(); } catch (err) { outline = null; }
    if (!outline || !outline.length) {
      tocEl.innerHTML = '<p class="reader__status">This report has no saved contents list. Scroll or jump by page number.</p>';
      return;
    }
    const list = await renderBranch(outline, 0);
    tocEl.appendChild(list);
  }

  async function renderBranch(items, depth) {
    const ul = document.createElement('ul');
    if (depth > 0) { ul.hidden = true; }
    for (const item of items) {
      const li = document.createElement('li');
      const row = document.createElement('div');
      row.className = 'reader__row';

      const twist = document.createElement('button');
      twist.type = 'button';
      twist.className = 'reader__twist';
      twist.textContent = '\u25B6';

      const link = document.createElement('button');
      link.type = 'button';
      link.className = 'reader__link';
      link.textContent = item.title;
      link.style.paddingLeft = (2 + depth * 4) + 'px';
      link.addEventListener('click', async () => {
        const n = await pageNumberFor(item);
        if (n) {
          goTo(n);
          tocEl.querySelectorAll('.reader__link').forEach((b) => b.classList.remove('is-current'));
          link.classList.add('is-current');
        }
      });

      row.appendChild(twist);
      row.appendChild(link);
      li.appendChild(row);

      if (item.items && item.items.length) {
        const child = await renderBranch(item.items, depth + 1);
        twist.setAttribute('aria-expanded', 'false');
        twist.setAttribute('aria-label', 'Show subsections of ' + item.title);
        twist.addEventListener('click', () => {
          const open = twist.getAttribute('aria-expanded') === 'true';
          twist.setAttribute('aria-expanded', open ? 'false' : 'true');
          child.hidden = open;
        });
        li.appendChild(child);
      } else {
        twist.classList.add('reader__twist--empty');
        twist.tabIndex = -1;
        twist.setAttribute('aria-hidden', 'true');
      }
      ul.appendChild(li);
    }
    return ul;
  }

  async function pageNumberFor(item) {
    try {
      let dest = item.dest;
      if (typeof dest === 'string') { dest = await doc.getDestination(dest); }
      if (!dest) { return null; }
      const index = await doc.getPageIndex(dest[0]);
      return index + 1;
    } catch (err) {
      return null;
    }
  }

  /* ---- Controls --------------------------------------------------------- */

  prevBtn.addEventListener('click', () => goTo(currentPage - 1));
  nextBtn.addEventListener('click', () => goTo(currentPage + 1));
  pageInput.addEventListener('change', () => goTo(Number(pageInput.value)));

  collapseBtn.addEventListener('click', () => {
    tocEl.querySelectorAll('.reader__twist[aria-expanded="true"]').forEach((t) => {
      t.setAttribute('aria-expanded', 'false');
      const sub = t.closest('li').querySelector('ul');
      if (sub) { sub.hidden = true; }
    });
  });

  /* Re-fit page widths after a resize, keeping the reader's proportions. */
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      const next = widthFor();
      if (!doc || Math.abs(next - railWidth) < 24) { return; }
      railWidth = next;
      rendered.clear();
      frames.forEach((f) => { f.textContent = ''; f.classList.add('reader__ph'); f.style.width = railWidth + 'px'; });
      doc.getPage(1).then((p) => {
        const v = p.getViewport({ scale: 1 });
        frames.forEach((f) => { f.style.height = Math.round(railWidth * (v.height / v.width)) + 'px'; });
        renderPage(currentPage);
      });
    }, 220);
  });

  build();
}
