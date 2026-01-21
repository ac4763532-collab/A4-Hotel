(function(){
  const params = new URLSearchParams(location.search);
  const tableNo = params.get('tableNo') || '';
  const tblInfo = document.getElementById('tblInfo');
  if (tblInfo) tblInfo.textContent = 'Table: ' + (tableNo || '-');

  const btnOnline = document.getElementById('btnOnline');
  const btnOffline = document.getElementById('btnOffline');
  const btnRedownload = document.getElementById('btnRedownload');
  const markPaidBtn = document.getElementById('markPaidBtn');
  const utrInput = document.getElementById('utrInput');
  let lastInvoiceNo = null;

  // Generate and download invoice PDF (copied structure from bill.js)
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

  async function createFinalBill() {
    if (!tableNo || Number(tableNo) < 0 || Number(tableNo) > 50) {
      alert('Missing or invalid table number. Go back and set a valid table number (0–50).');
      return null;
    }
    try {
      const resp = await fetch('/api/final-bill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tableNo })
      });
      const data = await resp.json().catch(()=>({success:false}));
      if (!resp.ok || !data.success) {
        throw new Error(data.message || 'Failed to create final bill');
      }
      try { sessionStorage.setItem('pendingFinalBill', JSON.stringify(data.order)); } catch(_) {}
      return { invoiceNo: data.invoiceNo, amount: Number(data.order?.total || data.order?.grandTotal || 0) };
    } catch (e) {
      console.error('final-bill error', e);
      alert('Failed to create final bill.');
      return null;
    }
  }

  btnOffline?.addEventListener('click', async ()=>{
    const res = await createFinalBill();
    if (!res) return;
    lastInvoiceNo = res.invoiceNo;
    // Auto-download invoice PDF while staying on page
    let order = null;
    try { const raw = sessionStorage.getItem('pendingFinalBill'); if (raw) order = JSON.parse(raw); } catch(_) {}
    if (order && String(order.invoiceNo) === String(lastInvoiceNo)) {
      generatePDF(order);
    } else {
      // Fallback: fetch order by invoice and then generate
      try {
        const resp = await fetch('/api/orders');
        if (resp.ok) {
          const data = await resp.json().catch(()=>({orders:[]}));
          const found = Array.isArray(data.orders) ? data.orders.find(o => String(o.invoiceNo) === String(lastInvoiceNo)) : null;
          if (found) generatePDF(found);
        }
      } catch(_) {}
    }
    // Show confirmation and allow marking paid if needed
    alert('Final bill created: ' + lastInvoiceNo + '. You can collect cash and then tap Mark Paid.');
  });

  btnOnline?.addEventListener('click', async ()=>{
    const res = await createFinalBill();
    if (!res) return;
    const { invoiceNo, amount } = res;
    lastInvoiceNo = invoiceNo;
    const pa = 'ac4763532@okhdfcbank'; // payee VPA
    const pn = 'Abhi Chavan';          // payee name
    const am = Math.max(0, Number(amount || 0)).toFixed(2);
    const tn = `Invoice ${invoiceNo}`;
    const cu = 'INR';
    // Build UPI intent deeplink
    // Note: amount omitted intentionally to avoid auto-fill in the UPI app
    const upiUrl = `upi://pay?pa=${encodeURIComponent(pa)}&pn=${encodeURIComponent(pn)}&tn=${encodeURIComponent(tn)}&cu=${encodeURIComponent(cu)}`;
    try {
      // Try to open UPI app
      window.location.href = upiUrl;
    } catch (_) {}
    // Reveal info section
    const info = document.getElementById('upiInfo');
    if (info) info.style.display = 'block';

    // Generate QR code from the same intent URL
    try {
      const qrBox = document.getElementById('upiQr');
      const amtEl = document.getElementById('upiAmt');
      if (qrBox) {
        qrBox.innerHTML = '';
        // eslint-disable-next-line no-undef
        new QRCode(qrBox, { text: upiUrl, width: 220, height: 220 });
      }
      if (amtEl) amtEl.textContent = `Amount (enter manually in app): ₹${am}`;
    } catch (e) {
      console.warn('QR gen failed', e);
    }
  });

  markPaidBtn?.addEventListener('click', async ()=>{
    const inv = lastInvoiceNo;
    const utr = (utrInput?.value || '').trim();
    if (!inv) { alert('No invoice generated yet. Click Online/Offline to create final bill first.'); return; }
    if (!utr) { alert('Enter UPI UTR / Ref No'); return; }
    try {
      const resp = await fetch(`/api/orders/${encodeURIComponent(inv)}/mark-paid`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ method: 'UPI', utr })
      });
      const data = await resp.json().catch(()=>({success:false}));
      if (!resp.ok || !data.success) throw new Error(data.message || 'Failed to mark paid');
      alert('Payment marked as paid.');
      location.href = '/admin/bill.html?auto=1&inv=' + encodeURIComponent(inv);
    } catch (e) {
      console.error('mark-paid failed', e);
      alert('Failed to mark as paid.');
    }
  });

  btnRedownload?.addEventListener('click', async ()=>{
    let inv = lastInvoiceNo;
    let order = null;
    if (!inv) {
      try {
        const raw = sessionStorage.getItem('pendingFinalBill');
        if (raw) { const o = JSON.parse(raw); inv = o?.invoiceNo || inv; order = o || order; }
      } catch(_) {}
    }
    if (!inv) {
      const p = new URLSearchParams(location.search);
      inv = p.get('inv') || '';
    }
    if (!inv) { alert('No invoice to download yet. Create a final bill first.'); return; }

    if (order && String(order.invoiceNo) === String(inv)) { await generatePDF(order); return; }

    try {
      const resp = await fetch('/api/orders');
      if (resp.ok) {
        const data = await resp.json().catch(()=>({orders:[]}));
        const found = Array.isArray(data.orders) ? data.orders.find(o => String(o.invoiceNo) === String(inv)) : null;
        if (found) { await generatePDF(found); return; }
      }
    } catch(_) {}
    alert('Could not find the invoice to download.');
  });
})();
