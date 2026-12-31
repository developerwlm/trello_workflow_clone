export function getControllerUrl() {
  return process.env.QA_CONTROLLER_URL || 'http://127.0.0.1:4001';
}

export async function waitGate() {
  const base = getControllerUrl();
  while (true) {
    try {
      const res = await fetch(`${base}/qa-api/control/gate`);
      if (!res.ok) break;
      const data = await res.json();
      if (data.stopped) {
        throw new Error('Test run stopped by QA operator');
      }
      if (!data.paused) break;
    } catch (err) {
      if (String(err.message).includes('stopped by QA operator')) throw err;
      break;
    }
    await new Promise((r) => setTimeout(r, 400));
  }
}

export async function emitTelemetry(page, payload = {}) {
  await waitGate();
  const base = getControllerUrl();

  let screenshotBase64 = '';
  let currentUrl = payload.currentUrl || '';
  if (page && !page.isClosed()) {
    try {
      currentUrl = currentUrl || page.url();
      const buf = await page.screenshot({ type: 'jpeg', quality: 65 });
      screenshotBase64 = buf.toString('base64');
    } catch {
      // Page might be mid-navigation
    }
  }

  try {
    await fetch(`${base}/qa-api/telemetry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...payload,
        currentUrl,
        screenshotBase64,
      }),
    });
  } catch {
    // Allow standalone Playwright CLI runs even if QA Controller server is not up
  }
}
