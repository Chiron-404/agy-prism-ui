// Optical frosted-glass tooltip CSS and Shadow-DOM-aware lifecycle manager.

export const OPTICAL_TOOLTIP_CSS = `
    .agy-opt-tip {
      position: fixed;
      left: 0;
      top: 0;
      z-index: 2147483647;
      pointer-events: none;
      visibility: hidden;
    }
    .agy-opt-tip[data-open="true"] {
      visibility: visible;
    }
    .agy-opt-tip-box {
      max-width: min(300px, calc(100vw - 16px));
      padding: 7px 10px;
      border-radius: 10px;
      background: var(--glass, var(--card, light-dark(rgba(255, 255, 255, 0.96), rgba(20, 23, 33, 0.96))));
      -webkit-backdrop-filter: blur(16px) saturate(1.25);
      backdrop-filter: blur(16px) saturate(1.25);
      border: 1px solid var(--glass-border, var(--border, light-dark(rgba(25, 45, 85, 0.11), rgba(200, 220, 255, 0.14))));
      box-shadow: inset 0 1px 0 var(--agy-opt-spec, light-dark(rgba(255, 255, 255, 0.92), rgba(255, 255, 255, 0.085))), 0 0 18px -6px var(--agy-opt-rim-halo, rgba(66, 133, 244, 0.16)), var(--agy-opt-menu-elev, 0 10px 26px -8px rgba(15, 23, 42, 0.24));
      color: var(--foreground, light-dark(#0f172a, #f1f5f9));
      font-family: inherit;
      font-size: 11.5px;
      font-weight: 400;
      line-height: 1.48;
      letter-spacing: normal;
      text-align: left;
      font-variant-numeric: tabular-nums;
      word-break: break-word;
      opacity: 0;
      transform: translateY(3px) scale(0.98);
      transition: opacity 120ms ease, transform 140ms cubic-bezier(0.22, 1, 0.36, 1);
    }
    .agy-opt-tip[data-open="true"] .agy-opt-tip-box {
      opacity: 1;
      transform: translateY(0) scale(1);
    }
    .agy-opt-tip-line + .agy-opt-tip-line {
      margin-top: 2px;
      color: var(--muted-foreground, light-dark(#475569, #94a3b8));
    }
    @media (prefers-reduced-motion: reduce) {
      .agy-opt-tip-box { transition: none; }
    }
  `;

export function bindOpticalTooltips(root) {
    if (!root || typeof root.querySelectorAll !== 'function' || typeof document === 'undefined' || typeof document.createElement !== 'function') {
      return () => {};
    }
    const container = root.body || root;
    if (!container || typeof container.appendChild !== 'function') return () => {};
    for (const stale of root.querySelectorAll('.agy-opt-tip')) stale.remove?.();

    const tip = document.createElement('div');
    tip.className = 'agy-opt-tip';
    tip.setAttribute('role', 'tooltip');
    tip.setAttribute('aria-hidden', 'true');
    const box = document.createElement('div');
    box.className = 'agy-opt-tip-box';
    tip.appendChild(box);
    container.appendChild(tip);

    let activeEl = null;
    let showTimer = 0;
    let lastHideAt = 0;
    let disposed = false;

    const scrubEl = (el) => {
      if (!el || typeof el.hasAttribute !== 'function' || !el.hasAttribute('title')) return;
      const raw = String(el.getAttribute('title') || '');
      if (raw.trim()) el.setAttribute('data-agy-tip', raw);
      else el.removeAttribute('data-agy-tip');
      el.removeAttribute('title');
    };
    const scrubTree = (node) => {
      if (!node || node.nodeType !== 1) return;
      scrubEl(node);
      if (typeof node.querySelectorAll === 'function') {
        for (const child of node.querySelectorAll('[title]')) scrubEl(child);
      }
    };
    for (const el of root.querySelectorAll('[title]')) scrubEl(el);

    const findTipTarget = (start) => {
      let cur = start;
      while (cur && cur !== root) {
        if (cur.nodeType === 1) {
          scrubEl(cur);
          const txt = cur.getAttribute?.('data-agy-tip');
          if (txt && txt.trim()) return cur;
        }
        cur = cur.parentNode;
      }
      return null;
    };

    const renderLines = (text) => {
      box.textContent = '';
      const lines = String(text || '').split('\n').filter(Boolean);
      for (const line of lines) {
        const div = document.createElement('div');
        div.className = 'agy-opt-tip-line';
        div.textContent = line;
        box.appendChild(div);
      }
    };

    const positionTip = (el) => {
      if (!el) return;
      tip.style.left = '0px';
      tip.style.top = '0px';
      const origin = typeof tip.getBoundingClientRect === 'function' ? tip.getBoundingClientRect() : { left: 0, top: 0 };
      const rect = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
      const boxRect = typeof box.getBoundingClientRect === 'function' ? box.getBoundingClientRect() : { width: 160, height: 32 };
      const vw = (typeof window !== 'undefined' && window.innerWidth) || document.documentElement?.clientWidth || 1280;
      const vh = (typeof window !== 'undefined' && window.innerHeight) || document.documentElement?.clientHeight || 800;
      const bw = boxRect.width || 160;
      const bh = boxRect.height || 32;
      let top = rect.top - bh - 8;
      if (top < 8) top = rect.bottom + 8;
      top = Math.max(8, Math.min(top, Math.max(8, vh - bh - 8)));
      let left = rect.left + (rect.width || 0) / 2 - bw / 2;
      left = Math.max(8, Math.min(left, Math.max(8, vw - bw - 8)));
      tip.style.left = Math.round(left - (origin.left || 0)) + 'px';
      tip.style.top = Math.round(top - (origin.top || 0)) + 'px';
    };

    const hideTip = () => {
      if (showTimer) {
        clearTimeout(showTimer);
        showTimer = 0;
      }
      if (tip.getAttribute('data-open') === 'true') {
        lastHideAt = Date.now();
      }
      activeEl = null;
      tip.removeAttribute('data-open');
      tip.setAttribute('aria-hidden', 'true');
    };

    const showNow = (el) => {
      if (disposed || !el) return;
      if (el.isConnected === false) {
        hideTip();
        return;
      }
      scrubEl(el);
      const text = el.getAttribute?.('data-agy-tip');
      if (!text || !text.trim()) {
        hideTip();
        return;
      }
      activeEl = el;
      renderLines(text);
      positionTip(el);
      tip.setAttribute('data-open', 'true');
      tip.setAttribute('aria-hidden', 'false');
    };

    const scheduleShow = (el, immediate = false) => {
      if (disposed || !el) return;
      if (showTimer) {
        clearTimeout(showTimer);
        showTimer = 0;
      }
      const warmSwitch = immediate || tip.getAttribute('data-open') === 'true' || (Date.now() - lastHideAt < 250);
      activeEl = el;
      if (warmSwitch) showNow(el);
      else showTimer = setTimeout(() => {
        showTimer = 0;
        if (activeEl === el) showNow(el);
      }, 150);
    };

    const onOver = (ev) => {
      const target = findTipTarget(ev.target);
      if (!target) return;
      if (activeEl === target && (tip.getAttribute('data-open') === 'true' || showTimer)) return;
      scheduleShow(target, false);
    };
    const onOut = (ev) => {
      if (!activeEl) return;
      const next = findTipTarget(ev.relatedTarget);
      if (next === activeEl) return;
      hideTip();
    };
    const onFocusIn = (ev) => {
      const target = findTipTarget(ev.target);
      if (target) scheduleShow(target, true);
    };
    const onFocusOut = () => hideTip();
    const onPointerDown = () => hideTip();
    const onKeyDown = (ev) => {
      if (ev?.key === 'Escape') hideTip();
    };
    const onScroll = () => {
      if (activeEl && tip.getAttribute('data-open') === 'true') hideTip();
    };

    let obs = null;
    if (typeof MutationObserver !== 'undefined') {
      obs = new MutationObserver((mutations) => {
        for (const m of mutations) {
          if (m.type === 'attributes') {
            if (m.attributeName === 'title') scrubEl(m.target);
            if (activeEl === m.target && tip.getAttribute('data-open') === 'true') {
              showNow(m.target);
            }
          } else if (m.type === 'childList') {
            for (const n of m.addedNodes || []) scrubTree(n);
          }
        }
      });
      obs.observe(container, { subtree: true, childList: true, attributes: true, attributeFilter: ['title', 'data-agy-tip'] });
    }

    root.addEventListener?.('mouseover', onOver);
    root.addEventListener?.('mouseout', onOut);
    root.addEventListener?.('focusin', onFocusIn);
    root.addEventListener?.('focusout', onFocusOut);
    root.addEventListener?.('pointerdown', onPointerDown);
    root.addEventListener?.('scroll', onScroll, true);
    document.addEventListener?.('keydown', onKeyDown);
    if (typeof window !== 'undefined') window.addEventListener?.('scroll', onScroll, true);

    return () => {
      disposed = true;
      hideTip();
      obs?.disconnect();
      root.removeEventListener?.('mouseover', onOver);
      root.removeEventListener?.('mouseout', onOut);
      root.removeEventListener?.('focusin', onFocusIn);
      root.removeEventListener?.('focusout', onFocusOut);
      root.removeEventListener?.('pointerdown', onPointerDown);
      root.removeEventListener?.('scroll', onScroll, true);
      document.removeEventListener?.('keydown', onKeyDown);
      if (typeof window !== 'undefined') window.removeEventListener?.('scroll', onScroll, true);
      tip.remove?.();
    };
  }
