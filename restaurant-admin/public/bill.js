(async function () {
  const billsContainer = document.getElementById('billsContainer');
  const params = new URLSearchParams(location.search);
  const auto = (params.get('auto') === '1' || params.get('auto') === 'true');
  const invParam = params.get('inv');
  

  function showMessage(msg, cls = 'loading') {
    billsContainer.innerHTML = `<div class="${cls}">${msg}</div>`;
  }

  function escapeHtml(s = '') { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }

  function renderBillCard(order) {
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
        <button class="btn secondary" data-action="view">View</button>
        <button class="btn" data-action="download">Download Invoice</button>
        <button class="btn danger" data-action="delete">Delete</button>
      </div>
    `;
    card.querySelector('[data-action="view"]').addEventListener('click', () => viewPDF(order));
    card.querySelector('[data-action="download"]').addEventListener('click', () => generatePDF(order));
    card.querySelector('[data-action="delete"]').addEventListener('click', async () => {
      if (!order.invoiceNo) { alert('Missing invoice number'); return; }
      if (!confirm(`Delete bill ${order.invoiceNo}?`)) return;
      try {
        const resp = await fetch(`/api/orders/${encodeURIComponent(order.invoiceNo)}`, { method: 'DELETE' });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || !data.success) throw new Error(data.message || 'Failed');
        await loadBills();
      } catch (e) {
        console.error('Delete bill failed', e);
        alert('Failed to delete bill.');
      }
    });
    return card;
  }

  

  function ensurePdfOverlay() {
    let ov = document.getElementById('pdfViewerOverlay');
    if (ov) return ov;
    ov = document.createElement('div');
    ov.id = 'pdfViewerOverlay';
    ov.style.display = 'none';
    ov.innerHTML = `
      <div id="pdfViewerBox">
        <button id="pdfViewerClose" class="btn danger">Close</button>
        <iframe id="pdfViewerFrame" style="width:100%;height:100%;border:0;"></iframe>
      </div>
    `;
    document.body.appendChild(ov);
    if (!document.getElementById('bill-pdf-viewer-styles')) {
      const st = document.createElement('style');
      st.id = 'bill-pdf-viewer-styles';
      st.textContent = `
        #pdfViewerOverlay{position:fixed;inset:0;background:rgba(0,0,0,.65);z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px}
        #pdfViewerBox{background:#fff;width:90vw;height:90vh;box-shadow:0 10px 30px rgba(0,0,0,.3);border-radius:8px;display:flex;flex-direction:column;overflow:hidden}
        #pdfViewerClose{align-self:flex-end;margin:8px}
        #pdfViewerFrame{flex:1}
        @media (max-width: 600px){#pdfViewerBox{width:100vw;height:100vh;border-radius:0}}
      `;
      document.head.appendChild(st);
    }
    const closeBtn = ov.querySelector('#pdfViewerClose');
    closeBtn.addEventListener('click', () => hidePdfOverlay());
    ov.addEventListener('click', (e) => { if (e.target === ov) hidePdfOverlay(); });
    return ov;
  }

  function showPdfOverlay(url) {
    const ov = ensurePdfOverlay();
    const frame = ov.querySelector('#pdfViewerFrame');
    frame.src = url;
    ov.style.display = 'flex';
  }

  function hidePdfOverlay() {
    const ov = document.getElementById('pdfViewerOverlay');
    if (ov) {
      const frame = ov.querySelector('#pdfViewerFrame');
      if (frame) frame.src = 'about:blank';
      ov.style.display = 'none';
    }
  }


  function generatePDFfromPayload(payload = {}) {
    const order = {
      invoiceNo: payload.invoiceNo,
      createdAt: Date.now(),
      tableNo: payload.tableNo,
      subtotal: payload.subtotal,
      gst: payload.gst,
      total: payload.total,
      items: payload.items || []
    };
    return generatePDF(order);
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

  async function viewPDF(order) {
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
      const url = doc.output('bloburl');
      showPdfOverlay(url);
    } catch (err) {
      console.error('PDF view failed', err);
      alert('Failed to open PDF in new tab.');
    }
  }

  async function loadBills() {
    showMessage('Loading bills...');
    try {
      const res = await fetch('/api/orders', { cache: 'no-store' });
      if (!res.ok) throw new Error('Failed to fetch bills');
      const data = await res.json();
      const orders = Array.isArray(data.orders) ? data.orders : (data || []);
      billsContainer.innerHTML = '';
      if (!orders.length) { showMessage('No bills found', 'no-orders'); return; }

      // List all bills
      orders.forEach(o => billsContainer.appendChild(renderBillCard(o)));

      // Auto-download target invoice if requested via query string
      if (auto) {
        let target = null;
        if (invParam) {
          target = orders.find(o => String(o.invoiceNo) === String(invParam));
        }
        if (!target) {
          // fallback to the most recent by createdAt or the last item
          target = orders.slice().sort((a,b)=> new Date(b.createdAt||0) - new Date(a.createdAt||0))[0] || orders[orders.length-1];
        }
        if (target) {
          generatePDF(target);
        } else {
          // If not found or API restricted, try sessionStorage fallback
          try {
            const raw = sessionStorage.getItem('pendingFinalBill');
            if (raw) {
              const payload = JSON.parse(raw);
              // If inv specified and mismatched, still allow single download
              if (!invParam || String(payload.invoiceNo) === String(invParam)) {
                generatePDFfromPayload(payload);
              }
              sessionStorage.removeItem('pendingFinalBill');
            }
          } catch (_) {}
        }
        // Clean URL to avoid repeat on refresh
        try { history.replaceState(null, '', location.pathname); } catch(_) {}
      }
    } catch (e) {
      console.error(e);
      showMessage('Failed to load bills.', 'no-orders');
      // On error (e.g., auth), still try sessionStorage fallback for auto-download
      if (auto) {
        try {
          const raw = sessionStorage.getItem('pendingFinalBill');
          if (raw) {
            const payload = JSON.parse(raw);
            generatePDFfromPayload(payload);
            sessionStorage.removeItem('pendingFinalBill');
            try { history.replaceState(null, '', location.pathname); } catch(_) {}
          }
        } catch (_) {}
      }
    }
  }

  await loadBills();

  // Clear all bills (admin only)
  const clearBtn = document.getElementById('clearAllBillsBtn');
  clearBtn?.addEventListener('click', async () => {
    if (!confirm('Clear all bills? This cannot be undone.')) return;
    try {
      const resp = await fetch('/api/orders', { method: 'DELETE' });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.success) throw new Error(data.message || 'Failed');
      alert('All bills cleared.');
      await loadBills();
    } catch (e) {
      console.error('Clear all bills failed', e);
      alert('Failed to clear bills. Are you logged in as admin?');
    }
  });
})();
