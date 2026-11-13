/**
 * The small circled "i" beside a label, and the popover it opens: Settings
 * has it on a row, the Publish window beside its title. One component, so the
 * two look and behave alike.
 *
 * The popover is its own element inside the dialog, not #tooltip-root: it
 * stays open while the pointer moves onto it, which the tooltip
 * (pointer-events: none) never does.
 *
 * `spec` = { aria, paragraphs }, where `paragraphs` is an array, or a function
 * returning one, read when the popover first opens (Settings derives some of
 * its lines from the editor bundle, which is not there at load). A paragraph
 * is a plain string or `{ head, body }`.
 */

export const INFO_SVG =
  '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.25"/><path fill="currentColor" d="M8 7.1a.75.75 0 0 1 .75.75v3.3a.75.75 0 1 1-1.5 0v-3.3A.75.75 0 0 1 8 7.1Zm0-2.35a.9.9 0 1 1 0 1.8.9.9 0 0 1 0-1.8Z"/></svg>';

export function attachInfoPopover(btn, spec) {
  if (!btn || !spec) return;
  const readParagraphs = () => {
    const p = spec.paragraphs;
    return (typeof p === 'function' ? p() : p) || [];
  };
  btn.setAttribute('aria-label', spec.aria || 'More information');
  let pop = null;
  let hideTimer = null;

  const hostEl = () => btn.closest('dialog') || btn.closest('.jar-dialog__card') || document.body;

  function ensurePop() {
    if (pop) return pop;
    pop = document.createElement('div');
    pop.className = 'jar-setting-info-popover';
    pop.setAttribute('role', 'tooltip');
    pop.hidden = true;
    // Six plain paragraphs read as a wall; the same six under short heads
    // read as a reference you can scan for the one you came for.
    for (const item of readParagraphs()) {
      if (item && item.head) {
        const h = document.createElement('p');
        h.className = 'jar-setting-info-head';
        h.textContent = item.head;
        pop.appendChild(h);
      }
      const p = document.createElement('p');
      p.className = 'jar-setting-info-tip';
      p.textContent = item && item.body != null ? item.body : item;
      pop.appendChild(p);
    }
    hostEl().appendChild(pop);
    pop.addEventListener('mouseenter', () => clearTimeout(hideTimer));
    pop.addEventListener('mouseleave', scheduleHide);
    return pop;
  }

  function positionPop() {
    const el = ensurePop();
    el.hidden = false;
    el.classList.remove('is-visible', 'tooltip-spout-left', 'tooltip-spout-right');
    el.style.visibility = 'hidden';
    el.style.left = '0';
    el.style.top = '0';
    const br = btn.getBoundingClientRect();
    const gap = 6;
    const pw = el.offsetWidth;
    const ph = el.offsetHeight;
    let left = br.right + gap;
    let top = br.top + (br.height - ph) / 2;
    let flipped = false;
    if (left + pw > window.innerWidth - 12) {
      left = br.left - gap - pw;
      flipped = true;
    }
    if (top + ph > window.innerHeight - 12) top = window.innerHeight - 12 - ph;
    if (top < 12) top = 12;
    el.style.position = 'fixed';
    el.style.left = left + 'px';
    el.style.top = top + 'px';
    el.classList.add(flipped ? 'tooltip-spout-right' : 'tooltip-spout-left');
    const anchorY = Math.max(10, Math.min(ph - 10, br.top + br.height / 2 - top));
    el.style.setProperty('--tooltip-arrow-y', anchorY + 'px');
    el.style.visibility = '';
    requestAnimationFrame(() => el.classList.add('is-visible'));
  }

  function show() {
    clearTimeout(hideTimer);
    positionPop();
  }

  function scheduleHide() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      if (!pop) return;
      pop.classList.remove('is-visible');
      pop.hidden = true;
    }, 120);
  }

  btn.addEventListener('mouseenter', show);
  btn.addEventListener('mouseleave', scheduleHide);
  btn.addEventListener('focusin', show);
  btn.addEventListener('focusout', scheduleHide);
}

/** The circled "i" itself, with its popover attached. */
export function infoButton(spec, extraClass) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'jar-setting-info' + (extraClass ? ' ' + extraClass : '');
  btn.innerHTML = INFO_SVG;
  attachInfoPopover(btn, spec);
  return btn;
}
