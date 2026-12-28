// Standalone Insights / Heatmap HTML page builder.

export function createHeatmapPage({ getHeatmapRendererScript }) {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Insights · Agy Prism UI</title>
  <style>
    @layer base {
      :root { color-scheme: light dark; }
      html, body { margin: 0; padding: 0; height: 100%; background: var(--background, light-dark(#f8fafc, #0b1120)); color: var(--foreground, light-dark(#0f172a, #f1f5f9)); font-family: "Google Sans Flex", "Google Sans", system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; }
      #heatmap-root { height: 100%; }
    }
  </style>
</head>
<body>
  <div id="heatmap-root"></div>
  <script>
    ${getHeatmapRendererScript()}
    const root = document.getElementById('heatmap-root');
    const urlParams = new URLSearchParams(window.location.search);
    const token = urlParams.get('token') || '';
    let latestData = null;

    let pollTimer = null;
    let scanPolls = 0;
    let lastHmSig = '';
    let reqSeq = 0;
    let appliedSeq = 0;
    function scheduleNextPoll() {
      if (pollTimer) clearTimeout(pollTimer);
      const delay = latestData?.scanning
        ? Math.min(15000, 2000 * Math.pow(2, Math.min(3, scanPolls)))
        : 15000;
      pollTimer = setTimeout(() => { void loadHeatmap(false); }, delay);
    }

    async function loadHeatmap(force = false) {
      const mySeq = ++reqSeq;
      if (force) scanPolls = 0;
      const qs = new URLSearchParams();
      if (force) qs.set('force', '1');
      if (token) qs.set('token', token);
      const qStr = qs.toString() ? '?' + qs.toString() : '';
      const headers = token ? { 'X-Sidecar-Token': token } : {};
      try {
        const res = await fetch('/api/heatmap' + qStr, { method: 'GET', headers });
        const nextData = await res.json();
        if (mySeq < appliedSeq) return;
        appliedSeq = mySeq;
        latestData = nextData;
        scanPolls = latestData?.scanning ? Math.min(4, scanPolls + 1) : 0;
        const nextSig = String(latestData?.generatedAt || 0) + ':' + (latestData?.scanning ? '1' : '0');
        if (force || nextSig !== lastHmSig) {
          lastHmSig = nextSig;
          globalThis.__agyPrismHeatmapUI.renderFullHeatmap(root, latestData, {
            showClose: false,
            onRefresh: () => loadHeatmap(true),
          });
        }
      } catch (e) {
        console.error(e);
      } finally {
        if (mySeq >= appliedSeq) scheduleNextPoll();
      }
    }

    globalThis.__agyPrismHeatmapUI.renderFullHeatmap(root, null, {
      showClose: false,
      onRefresh: () => loadHeatmap(true),
    });
    loadHeatmap(false);
  </script>
</body>
</html>`;
}
