// Admin page: lists all orders (checkout/printed bills) and allows PDF download per order.

(async function () {
  const ordersContainer = document.getElementById('ordersContainer');
  const searchInput = document.getElementById('searchOrder');
  const logoutBtn = document.getElementById('logoutBtn');
  const loginOverlay = document.getElementById('loginOverlay');
  const loginForm = document.getElementById('loginForm');
  const roleSel = document.getElementById('role');
  const passwordInput = document.getElementById('password');
  const enableVoiceBtn = document.getElementById('enableVoiceBtn');
  const testVoiceBtn = document.getElementById('testVoiceBtn');
  let autoTimer = null;
  let isLoading = false;
  // Track previous orders to detect new or updated checkouts
  let prevOrders = new Map(); // key: invoiceNo, value: hash string
  let initializedOrders = false;

  // ===== Speech Synthesis (female voice preferred) =====
  let preferredVoice = null;
  let voicesReady = false;
  const speakQueue = [];
  function _speakNow(text) {
    try {
      if (!window.speechSynthesis) return;
      const u = new SpeechSynthesisUtterance(text);
      if (preferredVoice) u.voice = preferredVoice;
      u.rate = 1;
      u.pitch = 1.1;
      u.volume = 1;
      window.speechSynthesis.speak(u);
    } catch(_) {}
  }

  // ===== Temp Orders (Checkouts not final) =====
  function ensureTempSection() {
    let sec = document.getElementById('tempOrdersSection');
    if (sec) return sec;
    sec = document.createElement('section');
    sec.id = 'tempOrdersSection';
    sec.innerHTML = `
      <h2 style="margin:10px 0 6px;color:#833233;">Current (Temp) Orders</h2>
      <div id="tempOrdersContainer" class="orders-grid"></div>
    `;
    const parent = ordersContainer?.parentElement || document.body;
    parent.insertBefore(sec, parent.firstChild);
    return sec;
  }

  function renderTempOrderCard(t) {
    const card = document.createElement('div');
    card.className = 'order-card';
    const date = new Date(t.createdAt || Date.now()).toLocaleString();
    const itemsHtml = (t.items || []).map(it => `<li><span>${escapeHtml(it.name)} x ${it.quantity}</span><span>${(Number(it.price||0)*Number(it.quantity||1)).toFixed(2)} RS</span></li>`).join('');
    card.innerHTML = `
      <div class="order-head">
        <div>
          <div><strong>Temp Order</strong></div>
          <div class="order-meta">Date: ${date} · Table: ${t.tableNo ?? 'N/A'}</div>
        </div>
        <div class="order-meta">
          <div>Items: ${(t.items||[]).length}</div>
          <div>Total: ${Number(t.total||0).toFixed(2)} RS</div>
        </div>
      </div>
      <ul class="items-list">${itemsHtml}</ul>
    `;
    return card;
  }

  async function loadTempOrders() {
    try {
      ensureTempSection();
      const box = document.getElementById('tempOrdersContainer');
      if (!box) return;
      box.innerHTML = '<div class="loading">Loading temp orders...</div>';
      const res = await fetch('/api/temp-orders', { cache: 'no-store' });
      if (!res.ok) {
        if (res.status === 401) { showLogin(); box.innerHTML = ''; return; }
        box.innerHTML = '<div class="no-orders">No temp orders</div>'; return;
      }
      const data = await res.json();
      const temps = Array.isArray(data.tempOrders) ? data.tempOrders : [];
      if (!temps.length) { box.innerHTML = '<div class="no-orders">No temp orders</div>'; return; }
      box.innerHTML = '';
      temps.forEach(t => box.appendChild(renderTempOrderCard(t)));
    } catch (e) {
      console.error('Failed to load temp orders', e);
    }
  }

  async function deleteOrder(order, cardEl) {
    try {
      const inv = order.invoiceNo || '';
      if (!inv) { alert('Missing invoice number'); return; }
      const yes = confirm(`Delete order ${inv}? This cannot be undone.`);
      if (!yes) return;
      const res = await fetch(`/api/orders/${encodeURIComponent(inv)}`, { method: 'DELETE' });
      if (!res.ok) {
        const msg = (await res.json().catch(() => ({ message: 'Delete failed' }))).message || 'Delete failed';
        alert(msg);
        return;
      }
      // Remove from DOM
      if (cardEl && cardEl.parentElement) cardEl.parentElement.removeChild(cardEl);
      // Update prevOrders snapshot to avoid false announcements
      const nextPrev = new Map(prevOrders);
      nextPrev.delete(String(inv));
      prevOrders = nextPrev;
    } catch (err) {
      console.error('Delete order error', err);
      alert('Failed to delete. Check server logs.');
    }
  }
  function pickFemaleVoice() {
    try {
      const synth = window.speechSynthesis;
      if (!synth) return;
      const voices = synth.getVoices();
      voicesReady = Array.isArray(voices) && voices.length > 0;
      // Try common female voice names, fallback to any English, then any
      preferredVoice = voices.find(v => /female/i.test(v.name))
        || voices.find(v => /Google UK English Female/i.test(v.name))
        || voices.find(v => v.lang && v.lang.toLowerCase().startsWith('en') && v.name.toLowerCase().includes('female'))
        || voices.find(v => v.lang && v.lang.toLowerCase().startsWith('en'))
        || voices[0]
        || null;
      if (voicesReady && speakQueue.length) {
        const q = speakQueue.splice(0, speakQueue.length);
        q.forEach(t => _speakNow(t));
      }
    } catch(_) {}
  }
  function speak(text) {
    try {
      if (!window.speechSynthesis) return;
      if (!voicesReady) {
        speakQueue.push(text);
        pickFemaleVoice();
        return;
      }
      _speakNow(text);
    } catch(_) {}
  }
  // Some browsers populate voices asynchronously
  if (window.speechSynthesis) {
    window.speechSynthesis.onvoiceschanged = pickFemaleVoice;
    // Attempt initial pick immediately as well
    pickFemaleVoice();
  }
  // ----- End Speech Synthesis -----

  let __voiceUnlocked = false;
  function __unlockVoice() {
    if (__voiceUnlocked) return;
    __voiceUnlocked = true;
    try { speak('Voice enabled'); } catch (_) {}
  }
  window.addEventListener('click', __unlockVoice, { once: true });
  window.addEventListener('keydown', __unlockVoice, { once: true });

  // ===== Mobile Responsive Enhancements (viewport + injected CSS) =====
  function ensureViewportMeta() {
    try {
      if (!document.querySelector('meta[name="viewport"]')) {
        const meta = document.createElement('meta');
        meta.name = 'viewport';
        meta.content = 'width=device-width, initial-scale=1, viewport-fit=cover';
        document.head.appendChild(meta);
      }
    } catch (_) {}
  }

  function injectResponsiveStyles() {
    try {
      if (document.getElementById('admin-responsive-styles')) return;
      const style = document.createElement('style');
      style.id = 'admin-responsive-styles';
      style.textContent = `
        /* Base layout tweaks */
        .order-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
        .order-actions { display: flex; gap: 10px; }
        .order-actions .btn { cursor: pointer; }

        /* Mobile adjustments */
        @media (max-width: 600px) {
          body { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; font-size: 16px; }
          #ordersContainer { padding: 8px; }
          .order-card { border-radius: 12px; padding: 12px; }
          .order-head { flex-direction: column; align-items: flex-start; }
          .order-meta { font-size: 14px; opacity: 0.9; }
          .items-list li { display: flex; justify-content: space-between; gap: 8px; padding: 8px 0; }
          .order-actions { flex-direction: column; }
          .order-actions .btn { width: 100%; padding: 12px; }
          input#searchOrder { width: 100%; max-width: 100%; box-sizing: border-box; }
        }
      `;
      document.head.appendChild(style);
    } catch (_) {}
  }
  // ----- End Mobile Responsive Enhancements -----

  function showMessage(msg, cls = 'loading') { ordersContainer.innerHTML = `<div class="${cls}">${msg}</div>`; }

  function showLogin() { if (loginOverlay) loginOverlay.style.display = 'block'; }
  function hideLogin() { if (loginOverlay) loginOverlay.style.display = 'none'; }

  async function checkAdmin() {
    try {
      const res = await fetch('/api/admin/me');
      if (!res.ok) return null;
      const data = await res.json();
      if (!data.authenticated || !data.admin || data.admin.isAdmin !== true) return null;
      return data.admin;
    } catch (e) {
      return null;
    }
  }

  function renderOrderCard(order) {
    // expected order shape: { invoiceNo, createdAt, tableNo, subtotal, gst, total, items: [{id,name,price,quantity,image}] }
    const card = document.createElement('div');
    card.className = 'order-card';
    const date = new Date(order.createdAt || Date.now()).toLocaleString();
    card.innerHTML = `
      <div class="order-head">
        <div>
          <div><strong>Invoice: ${order.invoiceNo || 'INV-' + (order.id || Date.now())}</strong></div>
          <div class="order-meta">Date: ${date} · Table: ${order.tableNo ?? 'N/A'}</div>
        </div>
        <div class="order-meta">
          <div>Items: ${(order.items || []).length}</div>
          <div>Total: ${Number(order.total || order.grandTotal || 0).toFixed(2)} RS</div>
        </div>
      </div>
      <ul class="items-list">
        ${(order.items || []).map(it => `<li><span>${escapeHtml(it.name)} x ${it.quantity}</span><span>${(Number(it.price || 0) * Number(it.quantity || 1)).toFixed(2)} RS</span></li>`).join('')}
      </ul>
      <div class="order-actions">
        <button class="btn secondary" data-action="view" aria-label="view">View</button>
        <button class="btn" data-action="download">Download Invoice</button>
        <button class="btn danger" data-action="clear">Clear</button>
      </div>
    `;
    // wire actions
    card.querySelector('[data-action="download"]').addEventListener('click', () => generatePDF(order));
    card.querySelector('[data-action="view"]').addEventListener('click', () => openOrderModal(order));
    card.querySelector('[data-action="clear"]').addEventListener('click', () => deleteOrder(order, card));
    return card;
  }

  function escapeHtml(s = '') { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }

  function openOrderModal(order) {
    // Simple modal replacement using window.open to display invoice html
    const win = window.open('', '_blank', 'width=800,height=900');
    if (!win) return alert('Popup blocked. Allow popups for this site to view invoice.');
    const itemsHtml = (order.items || []).map(it => `<tr><td>${escapeHtml(it.name)}</td><td>${it.quantity}</td><td>${Number(it.price || 0).toFixed(2)}</td><td>${(Number(it.price || 0) * Number(it.quantity || 1)).toFixed(2)}</td></tr>`).join('');
    win.document.write(`
      <html><head><title>Invoice ${order.invoiceNo}</title>
      <style>body{font-family:Arial;padding:18px}table{width:100%;border-collapse:collapse}td,th{padding:8px;border:1px solid #ddd}</style>
      </head><body>
      <h2>A4 HOTEL. — Invoice ${order.invoiceNo}</h2>
      <div>Date: ${new Date(order.createdAt || Date.now()).toLocaleString()}</div>
      <div>Table: ${order.tableNo ?? 'N/A'}</div>
      <table><thead><tr><th>Description</th><th>Qty</th><th>Unit</th><th>Total</th></tr></thead><tbody>${itemsHtml}</tbody></table>
      <h3>Subtotal: ${Number(order.subtotal || 0).toFixed(2)} RS</h3>
      <h3>GST: ${Number(order.gst || 0).toFixed(2)} RS</h3>
      <h2>Grand Total: ${Number(order.total || order.grandTotal || 0).toFixed(2)} RS</h2>
      <p><small>Printed at: ${new Date().toLocaleString()}</small></p>
      </body></html>`);
    win.document.close();
  }

  // Create a compact hash to detect meaningful order changes between refreshes
  function hashOrder(o = {}) {
    return [
      o.tableNo ?? 'N/A',
      Number(o.total || o.grandTotal || 0),
      (o.items || []).length
    ].join('|');
  }

  // Compare current list with previous snapshot and announce new or updated entries
  function announceEvents(prevMap, currentList) {
    try {
      const currMap = new Map();
      currentList.forEach(o => {
        const key = String(o.invoiceNo || o.id || o.createdAt || Math.random());
        currMap.set(key, { hash: hashOrder(o), order: o });
      });

      if (initializedOrders) {
        currMap.forEach((val, key) => {
          const was = prevMap.get(key);
          const o = val.order;
          const tableValid = o.tableNo && String(o.tableNo).toUpperCase() !== 'N/A';
          const tableLabel = tableValid ? `table ${o.tableNo}` : '';
          if (!was) {
            if (tableLabel) speak(`New order at ${tableLabel}`);
          } else if (was !== val.hash) {
            if (tableLabel) speak(`Checkout updated at ${tableLabel}`);
          }
        });
      }

      // Update baseline for next refresh
      const nextPrev = new Map();
      currMap.forEach((val, key) => nextPrev.set(key, val.hash));
      prevOrders = nextPrev;
      initializedOrders = true;
    } catch(_) {}
  }

  async function generatePDF(order) {
    try {
      const { jsPDF } = window.jspdf;
      const doc = new jsPDF({ unit: 'pt', format: 'A4' });
      const m = 40; let y = m;
      doc.setFontSize(16); doc.text('A4 HOTEL.', m, y); doc.setFontSize(10); doc.text(`Invoice: ${order.invoiceNo}`, 450, y);
      y += 18; doc.text(`Date: ${new Date(order.createdAt || Date.now()).toLocaleString()}`, m, y); doc.text(`Table: ${order.tableNo ?? 'N/A'}`, 450, y);
      y += 20; doc.setFontSize(11); doc.text('Description', m, y); doc.text('Qty', 350, y); doc.text('Unit', 420, y); doc.text('Total', 500, y);
      y += 12; doc.line(m, y, 560, y); y += 14; doc.setFontSize(10);
      (order.items || []).forEach(it => {
        const name = it.name || ''; const qty = Number(it.quantity || 1); const unit = Number(it.price || 0); const tot = qty * unit;
        doc.text(String(name), m, y);
        doc.text(String(qty), 350, y);
        doc.text(unit.toFixed(2) + ' RS', 420, y);
        doc.text(tot.toFixed(2) + ' RS', 500, y);
        y += 14;
        if (y > 740) { doc.addPage(); y = 40; }
      });
      y += 8; doc.line(m, y, 560, y); y += 18;
      doc.text(`Subtotal: ${Number(order.subtotal || 0).toFixed(2)} RS`, 400, y); y += 14;
      doc.text(`GST: ${Number(order.gst || 0).toFixed(2)} RS`, 400, y); y += 14;
      doc.setFontSize(12); doc.text(`Grand Total: ${Number(order.total || order.grandTotal || 0).toFixed(2)} RS`, 400, y);
      const fn = `${order.invoiceNo || 'invoice-' + Date.now()}.pdf`;
      doc.save(fn);
    } catch (err) {
      console.error('PDF generation failed', err);
      alert('Failed to generate PDF.');
    }
  }

  async function loadOrders() {
    if (isLoading) return; // prevent overlapping loads
    isLoading = true;
    showMessage('Loading temp orders...');
    try {
      // Only show temporary orders on admin page
      await loadTempOrders();
      // Clear final orders container, since we no longer display them here
      if (ordersContainer) ordersContainer.innerHTML = '';
    } catch (err) {
      console.error(err);
      showMessage('Failed to load temp orders. Check server.', 'no-orders');
    } finally {
      isLoading = false;
    }
  }

  function startAutoRefresh() {
    stopAutoRefresh();
    autoTimer = setInterval(() => { if (document.visibilityState === 'visible') loadOrders(); }, 10000);
    document.addEventListener('visibilitychange', onVisChange);
  }
  function stopAutoRefresh() { if (autoTimer) { clearInterval(autoTimer); autoTimer = null; } document.removeEventListener('visibilitychange', onVisChange); }
  function onVisChange() { if (document.visibilityState === 'visible') loadOrders(); }

  // search/filter
  function filterOrders() {
    const q = (searchInput.value || '').trim().toLowerCase();
    const box = document.getElementById('tempOrdersContainer');
    const container = box || ordersContainer;
    if (!container) return;
    Array.from(container.children).forEach(card => {
      const text = (card.textContent || '').toLowerCase();
      card.style.display = (!q || text.includes(q)) ? '' : 'none';
    });
  }

  logoutBtn?.addEventListener('click', async ()=>{
    await fetch('/api/admin/logout', { method:'POST' }).catch(()=>{});
    // After logout, show login overlay again
    showLogin();
    ordersContainer.innerHTML = '';
    stopAutoRefresh();
  });

  // Handle admin login form
  loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const role = roleSel?.value || 'admin';
    const password = passwordInput?.value || '';
    try {
      const res = await fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role, password }) });
      if (!res.ok) {
        const msg = (await res.json().catch(() => ({ message: 'Login failed' }))).message || 'Login failed';
        alert(msg);
        return;
      }
      hideLogin();
      await loadOrders();
      startAutoRefresh();
    } catch (err) {
      alert('Network error');
    }
  });

  searchInput?.addEventListener('input', filterOrders);
  
  // Voice buttons
  enableVoiceBtn?.addEventListener('click', () => { __unlockVoice(); speak('Voice enabled'); });
  testVoiceBtn?.addEventListener('click', () => { __unlockVoice(); speak('Test voice. New order at table six.'); });
  
  // Initialize
  injectResponsiveStyles(); // make UI mobile-friendly
  ensureViewportMeta(); // ensure proper mobile viewport
  // ----- Comment: Mobile responsiveness initialized -----
  await loadOrders();
  // startAutoRefresh(); // still disabled per request

})();