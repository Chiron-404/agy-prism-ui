// Isolated detached-canvas guard for PDF.js TextLayer 0x0 connected measurement canvases.
// Prevents Blink full-document RecalcStyle/Layout thrashing on interleaved DOM span insertion + measureText().
// Serialized into the Electron renderer by deck_injector.mjs (buildRuntimeBundle).

export function createPdfMeasureTextGuard() {
  if (
    typeof document === 'undefined'
    || typeof globalThis.CanvasRenderingContext2D !== 'function'
    || !globalThis.CanvasRenderingContext2D.prototype
  ) {
    return { dispose() {}, isActive: () => false };
  }
  const proto = globalThis.CanvasRenderingContext2D.prototype;
  const GUARD_SYM = Symbol.for('agyPrismUi.pdfMeasureGuard');
  if (proto[GUARD_SYM]?.active) {
    return { dispose() {}, isActive: () => false };
  }

  const origMeasureText = proto.measureText;
  const origFillText = proto.fillText;
  const origStrokeText = proto.strokeText;
  const origSave = proto.save;
  const origRestore = proto.restore;
  const origReset = typeof proto.reset === 'function' ? proto.reset : null;
  const origFontDesc = Object.getOwnPropertyDescriptor(proto, 'font');
  const origDirDesc = Object.getOwnPropertyDescriptor(proto, 'direction');
  const measureDesc = Object.getOwnPropertyDescriptor(proto, 'measureText');
  const fillDesc = Object.getOwnPropertyDescriptor(proto, 'fillText');
  const strokeDesc = Object.getOwnPropertyDescriptor(proto, 'strokeText');
  const saveDesc = Object.getOwnPropertyDescriptor(proto, 'save');
  const restoreDesc = Object.getOwnPropertyDescriptor(proto, 'restore');
  const resetDesc = origReset ? Object.getOwnPropertyDescriptor(proto, 'reset') : null;

  const canPatchProp = (desc) => Boolean(!desc || desc.writable || (desc.configurable && !desc.get && !desc.set));
  if (
    typeof origMeasureText !== 'function'
    || typeof origSave !== 'function'
    || typeof origRestore !== 'function'
    || !origFontDesc?.get
    || !origFontDesc?.set
    || !origFontDesc.configurable
    || !canPatchProp(measureDesc)
    || (typeof origFillText === 'function' && !canPatchProp(fillDesc))
    || (typeof origStrokeText === 'function' && !canPatchProp(strokeDesc))
    || !canPatchProp(saveDesc)
    || !canPatchProp(restoreDesc)
    || (origReset && !canPatchProp(resetDesc))
    || (origDirDesc && (!origDirDesc.configurable || !origDirDesc.get || !origDirDesc.set))
  ) {
    return { dispose() {}, isActive: () => false };
  }

  const canvasProto = typeof globalThis.HTMLCanvasElement === 'function' ? globalThis.HTMLCanvasElement.prototype : null;
  const origWidthDesc = canvasProto ? Object.getOwnPropertyDescriptor(canvasProto, 'width') : null;
  const origHeightDesc = canvasProto ? Object.getOwnPropertyDescriptor(canvasProto, 'height') : null;
  const canPatchCanvasDims = Boolean(
    canvasProto
    && origWidthDesc?.configurable && origWidthDesc.get && origWidthDesc.set
    && origHeightDesc?.configurable && origHeightDesc.get && origHeightDesc.set,
  );

  let active = true;
  let measuringDetached = false;
  let detachedCanvas = null;
  let detachedCtx = null;
  const ctxState = new WeakMap(); // ctx -> { font, stack, gen }
  const customDirCtxs = new WeakSet();
  const trackedCanvases = new WeakSet();
  const canvasResetGen = new WeakMap();
  const liveCtxRefs = typeof WeakRef === 'function' ? new Set() : null;
  const TEXT_STATE_PROPS = [
    'letterSpacing',
    'wordSpacing',
    'fontKerning',
    'fontStretch',
    'fontVariantCaps',
    'textRendering',
    'textAlign',
    'textBaseline',
  ];

  const ensureDetachedCtx = () => {
    if (!active) return null;
    if (detachedCtx) return detachedCtx;
    try {
      detachedCanvas = document.createElement('canvas');
      if (detachedCanvas) {
        detachedCanvas.width = 1;
        detachedCanvas.height = 1;
        detachedCtx = detachedCanvas.getContext?.('2d') || null;
      }
    } catch {
      detachedCanvas = null;
      detachedCtx = null;
    }
    return detachedCtx;
  };

  const getCanvasGen = (c) => (c ? (canvasResetGen.get(c) || 0) : 0);

  const isZeroConnectedCanvas = (ctx) => {
    const c = ctx?.canvas;
    if (!c || c.width !== 0 || c.height !== 0 || !c.isConnected) return false;
    if (c.ownerDocument && c.ownerDocument !== document) return false;
    return true;
  };

  const isStrictAbsoluteFont = (val) => {
    if (typeof val !== 'string') return false;
    const s = val.trim();
    if (!s || s.includes('/')) return false;
    if (/(?:\d|\.)(?:em|rem|ex|ch|lh|rlh|vw|vh|vmin|vmax|%)\b|\b(?:inherit|initial|unset|revert|revert-layer)\b|var\(/i.test(s)) {
      return false;
    }
    return /^(?:(?:italic|oblique|normal|small-caps|bold|bolder|lighter|[1-9]00)\s+)*\d+(?:\.\d+)?px\s+.+$/i.test(s);
  };

  const trackLiveCtx = (ctx) => {
    if (!liveCtxRefs) return;
    if (liveCtxRefs.size > 64) {
      for (const ref of [...liveCtxRefs]) {
        const target = ref.deref();
        if (!target || !ctxState.has(target)) liveCtxRefs.delete(ref);
      }
    }
    liveCtxRefs.add(new WeakRef(ctx));
  };

  const resolveState = (ctx) => {
    const st = ctxState.get(ctx);
    if (!st) return null;
    const c = ctx?.canvas;
    // Assigning canvas.width/height resets the native 2D context to defaults per HTML spec: discard stale cache.
    if (getCanvasGen(c) !== st.gen || (c && (c.width !== 0 || c.height !== 0))) {
      ctxState.delete(ctx);
      return null;
    }
    return st;
  };

  const flushState = (ctx) => {
    const st = resolveState(ctx);
    if (!st) return;
    ctxState.delete(ctx);
    try { origFontDesc.set.call(ctx, st.font); } catch {}
  };

  const syncTextPropsToDetached = (src, det) => {
    for (let i = 0; i < TEXT_STATE_PROPS.length; i++) {
      const k = TEXT_STATE_PROPS[i];
      if (!(k in src) || !(k in det)) continue;
      try {
        const v = src[k];
        if (det[k] !== v) det[k] = v;
      } catch {}
    }
  };

  const wrappedFontGet = function () {
    const st = resolveState(this);
    if (st) {
      if (active && isZeroConnectedCanvas(this) && !customDirCtxs.has(this)) return st.font;
      flushState(this);
    }
    return origFontDesc.get.call(this);
  };

  const wrappedFontSet = function (v) {
    if (
      active
      && !measuringDetached
      && !customDirCtxs.has(this)
      && isZeroConnectedCanvas(this)
      && isStrictAbsoluteFont(v)
    ) {
      const det = ensureDetachedCtx();
      if (det && this !== det) {
        const st = resolveState(this);
        let prevFont;
        if (st) {
          prevFont = st.font;
        } else {
          try { prevFont = origFontDesc.get.call(this) || '10px sans-serif'; } catch { prevFont = '10px sans-serif'; }
        }
        measuringDetached = true;
        let normalized = prevFont;
        try {
          if (origFontDesc.get.call(det) !== prevFont) origFontDesc.set.call(det, prevFont);
          origFontDesc.set.call(det, v);
          normalized = origFontDesc.get.call(det);
        } finally {
          measuringDetached = false;
        }
        const c = this.canvas;
        trackedCanvases.add(c);
        const gen = getCanvasGen(c);
        if (st) {
          st.font = normalized;
          st.gen = gen;
        } else {
          ctxState.set(this, { font: normalized, stack: [], gen });
          trackLiveCtx(this);
        }
        return;
      }
    }
    if (ctxState.has(this)) flushState(this);
    origFontDesc.set.call(this, v);
  };

  const wrappedDirGet = origDirDesc
    ? function () { return origDirDesc.get.call(this); }
    : null;
  const wrappedDirSet = origDirDesc
    ? function (v) {
        if (active && isZeroConnectedCanvas(this)) {
          customDirCtxs.add(this);
          if (ctxState.has(this)) flushState(this);
        }
        return origDirDesc.set.call(this, v);
      }
    : null;

  const wrappedSave = function () {
    const st = resolveState(this);
    if (st) {
      if (st.stack.length >= 64) flushState(this);
      else st.stack.push(st.font);
    }
    return origSave.apply(this, arguments);
  };

  const wrappedRestore = function () {
    const res = origRestore.apply(this, arguments);
    const st = resolveState(this);
    if (st) {
      if (st.stack.length > 0) {
        const prev = st.stack.pop();
        if (prev === null) ctxState.delete(this);
        else st.font = prev;
      } else {
        ctxState.delete(this);
      }
    }
    return res;
  };

  const wrappedReset = origReset
    ? function () {
        ctxState.delete(this);
        customDirCtxs.delete(this);
        return origReset.apply(this, arguments);
      }
    : null;

  const wrappedMeasureText = function () {
    const st = resolveState(this);
    if (
      active
      && !measuringDetached
      && arguments.length >= 1
      && typeof arguments[0] === 'string'
      && st
      && !customDirCtxs.has(this)
      && isZeroConnectedCanvas(this)
    ) {
      const det = ensureDetachedCtx();
      if (det && this !== det) {
        measuringDetached = true;
        try {
          if (origFontDesc.get.call(det) !== st.font) origFontDesc.set.call(det, st.font);
          syncTextPropsToDetached(this, det);
          return origMeasureText.apply(det, arguments);
        } finally {
          measuringDetached = false;
        }
      }
    }
    if (ctxState.has(this)) flushState(this);
    return origMeasureText.apply(this, arguments);
  };
  wrappedMeasureText.__agyPdfMeasureGuard = true;

  const wrappedFillText = typeof origFillText === 'function'
    ? function () {
        if (ctxState.has(this)) flushState(this);
        return origFillText.apply(this, arguments);
      }
    : null;

  const wrappedStrokeText = typeof origStrokeText === 'function'
    ? function () {
        if (ctxState.has(this)) flushState(this);
        return origStrokeText.apply(this, arguments);
      }
    : null;

  const wrappedWidthSet = canPatchCanvasDims
    ? function (v) {
        if (trackedCanvases.has(this)) canvasResetGen.set(this, (canvasResetGen.get(this) || 0) + 1);
        return origWidthDesc.set.call(this, v);
      }
    : null;

  const wrappedHeightSet = canPatchCanvasDims
    ? function (v) {
        if (trackedCanvases.has(this)) canvasResetGen.set(this, (canvasResetGen.get(this) || 0) + 1);
        return origHeightDesc.set.call(this, v);
      }
    : null;

  const restoreAll = () => {
    try { if (proto.measureText === wrappedMeasureText) proto.measureText = origMeasureText; } catch {}
    try { if (wrappedFillText && proto.fillText === wrappedFillText) proto.fillText = origFillText; } catch {}
    try { if (wrappedStrokeText && proto.strokeText === wrappedStrokeText) proto.strokeText = origStrokeText; } catch {}
    try { if (proto.save === wrappedSave) proto.save = origSave; } catch {}
    try { if (proto.restore === wrappedRestore) proto.restore = origRestore; } catch {}
    try { if (wrappedReset && proto.reset === wrappedReset) proto.reset = origReset; } catch {}
    try {
      const curFont = Object.getOwnPropertyDescriptor(proto, 'font');
      if (curFont?.get === wrappedFontGet && curFont?.set === wrappedFontSet) {
        Object.defineProperty(proto, 'font', origFontDesc);
      }
    } catch {}
    try {
      if (origDirDesc && wrappedDirGet && wrappedDirSet) {
        const curDir = Object.getOwnPropertyDescriptor(proto, 'direction');
        if (curDir?.get === wrappedDirGet && curDir?.set === wrappedDirSet) {
          Object.defineProperty(proto, 'direction', origDirDesc);
        }
      }
    } catch {}
    if (canPatchCanvasDims) {
      try {
        const curW = Object.getOwnPropertyDescriptor(canvasProto, 'width');
        if (curW?.set === wrappedWidthSet) Object.defineProperty(canvasProto, 'width', origWidthDesc);
      } catch {}
      try {
        const curH = Object.getOwnPropertyDescriptor(canvasProto, 'height');
        if (curH?.set === wrappedHeightSet) Object.defineProperty(canvasProto, 'height', origHeightDesc);
      } catch {}
    }
    try {
      if (proto[GUARD_SYM] === record) delete proto[GUARD_SYM];
    } catch {}
  };

  const record = { active: true };
  try {
    Object.defineProperty(proto, 'font', {
      configurable: true,
      enumerable: origFontDesc.enumerable,
      get: wrappedFontGet,
      set: wrappedFontSet,
    });
    const checkFont = Object.getOwnPropertyDescriptor(proto, 'font');
    if (checkFont?.get !== wrappedFontGet || checkFont?.set !== wrappedFontSet) throw new Error('font patch rejected');

    proto.measureText = wrappedMeasureText;
    if (proto.measureText !== wrappedMeasureText) throw new Error('measureText patch rejected');

    proto.save = wrappedSave;
    if (proto.save !== wrappedSave) throw new Error('save patch rejected');

    proto.restore = wrappedRestore;
    if (proto.restore !== wrappedRestore) throw new Error('restore patch rejected');

    if (wrappedReset) {
      proto.reset = wrappedReset;
      if (proto.reset !== wrappedReset) throw new Error('reset patch rejected');
    }
    if (wrappedFillText) {
      proto.fillText = wrappedFillText;
      if (proto.fillText !== wrappedFillText) throw new Error('fillText patch rejected');
    }
    if (wrappedStrokeText) {
      proto.strokeText = wrappedStrokeText;
      if (proto.strokeText !== wrappedStrokeText) throw new Error('strokeText patch rejected');
    }
    if (origDirDesc && wrappedDirGet && wrappedDirSet) {
      Object.defineProperty(proto, 'direction', {
        configurable: true,
        enumerable: origDirDesc.enumerable,
        get: wrappedDirGet,
        set: wrappedDirSet,
      });
    }
    if (canPatchCanvasDims) {
      Object.defineProperty(canvasProto, 'width', {
        configurable: true,
        enumerable: origWidthDesc.enumerable,
        get: origWidthDesc.get,
        set: wrappedWidthSet,
      });
      Object.defineProperty(canvasProto, 'height', {
        configurable: true,
        enumerable: origHeightDesc.enumerable,
        get: origHeightDesc.get,
        set: wrappedHeightSet,
      });
    }
    proto[GUARD_SYM] = record;
  } catch {
    active = false;
    record.active = false;
    restoreAll();
    detachedCtx = null;
    detachedCanvas = null;
    return { dispose() {}, isActive: () => false };
  }

  return {
    isActive: () => active,
    dispose() {
      if (!active) return;
      active = false;
      record.active = false;
      // Commit still-live pending fonts to their native contexts before restoring descriptors so hot-reload keeps state.
      if (liveCtxRefs) {
        for (const ref of liveCtxRefs) {
          const ctx = ref.deref();
          if (ctx) flushState(ctx);
        }
        liveCtxRefs.clear();
      }
      restoreAll();
      detachedCtx = null;
      detachedCanvas = null;
    },
  };
}
