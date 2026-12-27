// GPU-composited prism halo layers, queued-messages geometry tracker, and rAF-coalesced pointer tracking.

export function createOpticalHaloController({ getPrefs, setDataIfChanged, setStyleIfChanged }) {
  let pointerBound = false;
  let lastPointer = null;
  let pendingPointer = null;
  let pointerRaf = 0;
  let onDocPointerMove = null;
  let onDocPointerLeave = null;
  let onDocInput = null;
  let typingTimer = 0;
  let typingBoxTimer = 0;
  let mountedPrismLayers = new WeakMap();
  let lastQueueParent = null;
  let queueResizeObserver = null;
  let observedQueueParent = null;
  let observedQueueCard = null;
  let observedQueueSiblingCount = -1;

  function countNativeChildren(el) {
    if (!el) return -1;
    const children = el.children;
    if (!children || typeof children.length !== 'number') {
      return el.childElementCount ?? -1;
    }
    let count = 0;
    for (let i = 0; i < children.length; i++) {
      if (!children[i]?.hasAttribute?.('data-agy-opt-prism-layer')) count++;
    }
    return count;
  }

  function ensurePrismLayer(host, layerKey, wrapperClass, rotorClass) {
    if (typeof document === 'undefined' || !host || typeof host.appendChild !== 'function' || typeof document.createElement !== 'function') {
      return null;
    }
    let map = mountedPrismLayers.get(host);
    if (!map) {
      map = Object.create(null);
      mountedPrismLayers.set(host, map);
    }
    let el = map[layerKey];
    if (el && el.parentElement === host) return el;
    el = host.querySelector?.(`[data-agy-opt-prism-layer="${layerKey}"]`) || null;
    if (el && el.parentElement === host) {
      map[layerKey] = el;
      return el;
    }
    const wrapper = document.createElement('span');
    const rotor = document.createElement('span');
    if (!wrapper || !rotor || wrapper === rotor || typeof wrapper.appendChild !== 'function') {
      return null;
    }
    wrapper.className = wrapperClass;
    wrapper.setAttribute?.('data-agy-opt-prism-layer', layerKey);
    wrapper.setAttribute?.('aria-hidden', 'true');
    wrapper.setAttribute?.('role', 'presentation');
    rotor.className = `agy-opt-prism-rotor ${rotorClass}`;
    rotor.setAttribute?.('aria-hidden', 'true');
    wrapper.appendChild(rotor);
    host.appendChild(wrapper);
    map[layerKey] = wrapper;
    return wrapper;
  }

  function removePrismLayerFromHost(host, layerKey) {
    if (!host) return;
    const map = mountedPrismLayers.get(host);
    const cached = map?.[layerKey];
    if (cached) {
      cached.remove?.();
      delete map[layerKey];
    }
    const found = host.querySelector?.(`[data-agy-opt-prism-layer="${layerKey}"]`);
    if (found && found.parentElement === host) found.remove?.();
  }

  function removeAllPrismLayers(filterAttr = '') {
    if (typeof document === 'undefined') return;
    const sel = filterAttr ? `[data-agy-opt-prism-layer="${filterAttr}"]` : '[data-agy-opt-prism-layer]';
    for (const el of document.querySelectorAll(sel)) {
      el.remove?.();
    }
    if (!filterAttr) mountedPrismLayers = new WeakMap();
  }

  function syncPrismLayers(enabled, queueCard = null) {
    if (typeof document === 'undefined') return;
    if (!enabled) {
      removeAllPrismLayers();
      return;
    }
    for (const composer of document.querySelectorAll('.surface-composer')) {
      ensurePrismLayer(composer, 'composer-rim', 'agy-opt-prism-rim', 'agy-opt-prism-rotor-rim');
      ensurePrismLayer(composer, 'composer-bloom', 'agy-opt-prism-bloom', 'agy-opt-prism-rotor-bloom');
    }
    if (queueCard && queueCard.parentElement) {
      ensurePrismLayer(queueCard, 'queue-rim', 'agy-opt-prism-rim agy-opt-prism-queue-rim', 'agy-opt-prism-rotor-rim');
      ensurePrismLayer(queueCard.parentElement, 'queue-bloom', 'agy-opt-prism-bloom agy-opt-prism-queue-bloom', 'agy-opt-prism-rotor-bloom');
    } else {
      removeAllPrismLayers('queue-rim');
      removeAllPrismLayers('queue-bloom');
    }
  }

  function disconnectQueueResizeObserver() {
    if (queueResizeObserver) {
      queueResizeObserver.disconnect?.();
      queueResizeObserver = null;
    }
    observedQueueParent = null;
    observedQueueCard = null;
    observedQueueSiblingCount = -1;
  }

  function clearQueueGeometry(parentEl = lastQueueParent, { keepPointer = false, keepOwner = false } = {}) {
    if (parentEl) {
      removePrismLayerFromHost(parentEl, 'queue-bloom');
      for (const prop of ['--agy-q-top', '--agy-q-left', '--agy-q-width', '--agy-q-height']) {
        parentEl.style?.removeProperty?.(prop);
      }
      if (!keepPointer) {
        for (const prop of ['--agy-px', '--agy-py', '--agy-near-alpha']) {
          parentEl.style?.removeProperty?.(prop);
        }
      }
      if (parentEl.getAttribute?.('data-agy-opt-q-ready') !== null) {
        parentEl.removeAttribute?.('data-agy-opt-q-ready');
      }
    }
    if (!keepOwner && (!parentEl || parentEl === lastQueueParent)) {
      lastQueueParent = null;
    }
  }

  function applyQueueParentGeometry(parentEl, qRect, pRect) {
    if (!parentEl) return { valid: false, changed: false };
    if (!qRect || !pRect || !Number.isFinite(qRect.width) || !Number.isFinite(qRect.height) || qRect.width <= 0 || qRect.height <= 0) {
      const wasReady = parentEl.getAttribute?.('data-agy-opt-q-ready') === '1';
      clearQueueGeometry(parentEl, { keepOwner: true });
      return { valid: false, changed: wasReady };
    }
    const fmtPx = (v) => Number(v.toFixed(1)) + 'px';
    const nextTop = fmtPx(qRect.top - pRect.top - (Number(parentEl.clientTop) || 0));
    const nextLeft = fmtPx(qRect.left - pRect.left - (Number(parentEl.clientLeft) || 0));
    const nextWidth = fmtPx(qRect.width);
    const nextHeight = fmtPx(qRect.height);
    const changed =
      parentEl.style?.getPropertyValue?.('--agy-q-top') !== nextTop ||
      parentEl.style?.getPropertyValue?.('--agy-q-left') !== nextLeft ||
      parentEl.style?.getPropertyValue?.('--agy-q-width') !== nextWidth ||
      parentEl.style?.getPropertyValue?.('--agy-q-height') !== nextHeight ||
      parentEl.getAttribute?.('data-agy-opt-q-ready') !== '1';
    setStyleIfChanged(parentEl, '--agy-q-top', nextTop);
    setStyleIfChanged(parentEl, '--agy-q-left', nextLeft);
    setStyleIfChanged(parentEl, '--agy-q-width', nextWidth);
    setStyleIfChanged(parentEl, '--agy-q-height', nextHeight);
    if (parentEl.getAttribute?.('data-agy-opt-q-ready') !== '1') {
      parentEl.setAttribute?.('data-agy-opt-q-ready', '1');
    }
    return { valid: true, changed };
  }

  function syncQueueGeometry(queueSel, { skipPointerRefresh = false } = {}) {
    if (typeof document === 'undefined') return false;
    const qCard = document.querySelector(queueSel);
    if (!getPrefs().opticalPrismRim || !qCard) {
      clearQueueGeometry();
      removeAllPrismLayers('queue-rim');
      removeAllPrismLayers('queue-bloom');
      disconnectQueueResizeObserver();
      return Boolean(qCard);
    }
    const parent = qCard.parentElement;
    if (lastQueueParent && lastQueueParent !== parent) {
      clearQueueGeometry(lastQueueParent);
    }
    if (!parent) {
      disconnectQueueResizeObserver();
      return true;
    }
    if (typeof globalThis.ResizeObserver === 'function' && (observedQueueParent !== parent || observedQueueCard !== qCard)) {
      disconnectQueueResizeObserver();
      queueResizeObserver = new globalThis.ResizeObserver(() => {
        const visibleNow = syncQueueGeometry(queueSel);
        setDataIfChanged(document.documentElement, 'agyOptHasQueue', visibleNow ? '1' : '0');
      });
      queueResizeObserver.observe?.(parent);
      queueResizeObserver.observe?.(qCard);
      observedQueueParent = parent;
      observedQueueCard = qCard;
    }
    observedQueueSiblingCount = countNativeChildren(parent);
    const { valid, changed } = applyQueueParentGeometry(parent, qCard.getBoundingClientRect?.(), parent.getBoundingClientRect?.());
    lastQueueParent = parent;
    if (valid) {
      ensurePrismLayer(qCard, 'queue-rim', 'agy-opt-prism-rim agy-opt-prism-queue-rim', 'agy-opt-prism-rotor-rim');
      ensurePrismLayer(parent, 'queue-bloom', 'agy-opt-prism-bloom agy-opt-prism-queue-bloom', 'agy-opt-prism-rotor-bloom');
    }
    if (!valid && changed && qCard.hasAttribute?.('data-agy-opt-near')) {
      clearNearState(qCard);
    } else if (changed && !skipPointerRefresh && lastPointer && pointerBound) {
      updateTrackedNear(lastPointer.x, lastPointer.y, true);
    }
    return valid;
  }

  function clearNearState(cardEl) {
    if (!cardEl) return;
    cardEl.style.setProperty('--agy-near-alpha', '0');
    cardEl.style.removeProperty('--agy-px');
    cardEl.style.removeProperty('--agy-py');
    cardEl.removeAttribute('data-agy-opt-near');
    if (cardEl.matches?.('[data-testid="queued-messages-card"]') && cardEl.parentElement) {
      cardEl.parentElement.style.setProperty('--agy-near-alpha', '0');
      cardEl.parentElement.style.removeProperty('--agy-px');
      cardEl.parentElement.style.removeProperty('--agy-py');
    }
  }

  function updateTrackedNear(clientX, clientY, skipGeom = false) {
    if (typeof document === 'undefined') return;
    const trackedSelector = '.surface-composer, [data-testid="queued-messages-card"]';
    const PROXIMITY_RADIUS = 120;
    for (const cardEl of document.querySelectorAll(trackedSelector)) {
      const r = cardEl.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) {
        if (cardEl.hasAttribute('data-agy-opt-near')) clearNearState(cardEl);
        continue;
      }
      const dx = Math.max(r.left - clientX, 0, clientX - r.right);
      const dy = Math.max(r.top - clientY, 0, clientY - r.bottom);
      const dist = Math.hypot(dx, dy);
      if (dist < PROXIMITY_RADIUS) {
        const isQueued = Boolean(cardEl.matches?.('[data-testid="queued-messages-card"]') && cardEl.parentElement);
        const pRect = !skipGeom && isQueued ? cardEl.parentElement.getBoundingClientRect?.() : null;
        const alpha = Math.pow(1 - dist / PROXIMITY_RADIUS, 1.35);
        const px = Math.round(clientX - r.left) + 'px';
        const py = Math.round(clientY - r.top) + 'px';
        const aStr = alpha.toFixed(3);
        setStyleIfChanged(cardEl, '--agy-px', px);
        setStyleIfChanged(cardEl, '--agy-py', py);
        setStyleIfChanged(cardEl, '--agy-near-alpha', aStr);
        if (isQueued) {
          if (!skipGeom) {
            if (lastQueueParent && lastQueueParent !== cardEl.parentElement) {
              clearQueueGeometry(lastQueueParent);
            }
            applyQueueParentGeometry(cardEl.parentElement, r, pRect);
            lastQueueParent = cardEl.parentElement;
          }
          setStyleIfChanged(cardEl.parentElement, '--agy-px', px);
          setStyleIfChanged(cardEl.parentElement, '--agy-py', py);
          setStyleIfChanged(cardEl.parentElement, '--agy-near-alpha', aStr);
        }
        if (cardEl.getAttribute('data-agy-opt-near') !== '1') {
          cardEl.setAttribute('data-agy-opt-near', '1');
        }
      } else if (cardEl.hasAttribute('data-agy-opt-near')) {
        clearNearState(cardEl);
      }
    }
  }

  function refreshPointer(pt) {
    if (!pointerBound || typeof document === 'undefined' || document.hidden) return;
    if (pt && Number.isFinite(pt.x) && Number.isFinite(pt.y)) {
      lastPointer = { x: pt.x, y: pt.y };
    }
    if (lastPointer) {
      updateTrackedNear(lastPointer.x, lastPointer.y);
    }
  }

  function flushPointerMove() {
    const pt = pendingPointer;
    pendingPointer = null;
    if (!pt || !pointerBound || typeof document === 'undefined' || document.hidden) return;
    const menu = pt.target?.closest?.('.surface-glass, [role="menu"], [role="listbox"], [data-slot="popover-content"], [data-slot="dropdown-menu-content"]');
    if (menu) {
      const mr = menu.getBoundingClientRect();
      if (mr.width > 0 && mr.height > 0) {
        setStyleIfChanged(menu, '--agy-mx', Math.round(pt.x - mr.left) + 'px');
        setStyleIfChanged(menu, '--agy-my', Math.round(pt.y - mr.top) + 'px');
      }
    }
    updateTrackedNear(pt.x, pt.y);
  }

  function cancelPendingPointerRaf() {
    if (pointerRaf) {
      globalThis.cancelAnimationFrame?.(pointerRaf);
      pointerRaf = 0;
    }
    pendingPointer = null;
  }

  function syncPointerTracker(enabled) {
    if (typeof document === 'undefined') return;
    const trackedSelector = '.surface-composer, [data-testid="queued-messages-card"]';
    if (!enabled) {
      cancelPendingPointerRaf();
      if (pointerBound) {
        document.removeEventListener('pointermove', onDocPointerMove);
        document.removeEventListener('pointerleave', onDocPointerLeave);
        globalThis.removeEventListener?.('blur', onDocPointerLeave);
        document.removeEventListener('input', onDocInput, true);
        pointerBound = false;
      }
      lastPointer = null;
      if (typingTimer) {
        clearTimeout(typingTimer);
        typingTimer = 0;
      }
      if (typingBoxTimer) {
        clearTimeout(typingBoxTimer);
        typingBoxTimer = 0;
      }
      for (const el of document.querySelectorAll(trackedSelector)) {
        clearNearState(el);
        el.removeAttribute('data-agy-opt-typing');
        el.removeAttribute('data-agy-opt-typing-box');
      }
      return;
    }
    if (pointerBound) return;
    pointerBound = true;

    onDocPointerMove = (e) => {
      if (document.hidden) return;
      lastPointer = { x: e.clientX, y: e.clientY };
      pendingPointer = { x: e.clientX, y: e.clientY, target: e.target || null };
      if (typeof globalThis.requestAnimationFrame === 'function') {
        if (!pointerRaf) {
          pointerRaf = globalThis.requestAnimationFrame(() => {
            pointerRaf = 0;
            flushPointerMove();
          });
        }
      } else {
        flushPointerMove();
      }
    };

    onDocPointerLeave = () => {
      cancelPendingPointerRaf();
      lastPointer = null;
      for (const cardEl of document.querySelectorAll(trackedSelector)) {
        if (cardEl.hasAttribute('data-agy-opt-near')) {
          clearNearState(cardEl);
        }
      }
    };

    onDocInput = (e) => {
      const composer = e.target?.closest?.('.surface-composer');
      if (!composer) return;
      const card = composer.querySelector('.surface-composer-card');
      if (card) {
        const topOff = Math.max(1, Math.round(card.getBoundingClientRect().top - composer.getBoundingClientRect().top));
        composer.style.setProperty('--agy-card-top', topOff + 'px');
      }
      if (composer.getAttribute('data-agy-opt-typing') !== '1') {
        composer.setAttribute('data-agy-opt-typing', '1');
      }
      if (composer.getAttribute('data-agy-opt-typing-box') !== '1') {
        composer.setAttribute('data-agy-opt-typing-box', '1');
      }
      if (typingTimer) clearTimeout(typingTimer);
      if (typingBoxTimer) {
        clearTimeout(typingBoxTimer);
        typingBoxTimer = 0;
      }
      typingTimer = setTimeout(() => {
        typingTimer = 0;
        for (const el of document.querySelectorAll('.surface-composer[data-agy-opt-typing="1"]')) {
          el.removeAttribute('data-agy-opt-typing');
        }
        typingBoxTimer = setTimeout(() => {
          typingBoxTimer = 0;
          for (const el of document.querySelectorAll('.surface-composer[data-agy-opt-typing-box="1"]')) {
            el.removeAttribute('data-agy-opt-typing-box');
          }
        }, 460);
      }, 2200);
    };

    document.addEventListener('pointermove', onDocPointerMove, { passive: true });
    document.addEventListener('pointerleave', onDocPointerLeave, { passive: true });
    globalThis.addEventListener?.('blur', onDocPointerLeave, { passive: true });
    document.addEventListener('input', onDocInput, { passive: true, capture: true });
  }

  function reconcileQueueOnMutation(queueSel, qNow) {
    const parentNow = qNow?.parentElement ?? null;
    const sibCountNow = countNativeChildren(parentNow);
    if (!qNow) {
      if (lastQueueParent || observedQueueCard) syncQueueGeometry(queueSel);
      return false;
    }
    if (qNow !== observedQueueCard || parentNow !== observedQueueParent || sibCountNow !== observedQueueSiblingCount) {
      return syncQueueGeometry(queueSel);
    }
    return getPrefs().opticalPrismRim
      ? parentNow?.getAttribute?.('data-agy-opt-q-ready') === '1'
      : true;
  }

  function dispose() {
    syncPointerTracker(false);
    clearQueueGeometry();
    removeAllPrismLayers();
    disconnectQueueResizeObserver();
  }

  return {
    syncPrismLayers,
    removeAllPrismLayers,
    syncQueueGeometry,
    reconcileQueueOnMutation,
    syncPointerTracker,
    refreshPointer,
    dispose,
  };
}
