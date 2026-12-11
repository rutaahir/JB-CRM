import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

export interface PaymentReceiptPdfData {
  partyName: string;
  partyPhone?: string;
  paymentDate: string;
  paymentMode: string;
  referenceNumber?: string;
  billNumber?: string;
  amountPaid: number;
  newBalance: number;
}

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const sanitizeFilePart = (value: string): string =>
  value
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'Party';

export const buildPaymentReceiptHtml = (r: PaymentReceiptPdfData, autoPrint = false): string => {
  const amountFormatted = r.amountPaid.toLocaleString('en-IN', { minimumFractionDigits: 2 });
  const balanceFormatted = r.newBalance.toLocaleString('en-IN', { minimumFractionDigits: 2 });

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Payment Receipt - ${escapeHtml(r.partyName)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px;
      font-family: Arial, "Noto Sans Gujarati", sans-serif;
      color: #111827;
      background: #ffffff;
    }
    .receipt-sheet {
      max-width: 620px;
      margin: 0 auto;
      border: 2px solid #0B3B24;
      border-radius: 12px;
      padding: 24px;
      background: #ffffff;
    }
    .hdr {
      text-align: center;
      border-bottom: 2px solid #0B3B24;
      padding-bottom: 12px;
      margin-bottom: 16px;
    }
    .hdr h1 {
      margin: 0;
      color: #0B3B24;
      font-size: 20px;
      letter-spacing: 0.5px;
    }
    .hdr p {
      margin: 4px 0 0;
      font-size: 12px;
      color: #4b5563;
      font-weight: 600;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
      margin-top: 8px;
    }
    td {
      padding: 8px 10px;
      border-bottom: 1px solid #e5e7eb;
    }
    td.lbl {
      font-weight: bold;
      color: #4b5563;
      width: 42%;
    }
    .amt-box {
      margin-top: 16px;
      padding: 14px;
      background: #ecfdf5;
      border: 1px solid #6ee7b7;
      border-radius: 8px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .amt-label {
      font-size: 11px;
      color: #065f46;
      font-weight: bold;
    }
    .amt-value {
      font-size: 20px;
      font-weight: 900;
      color: #064e3b;
      margin-top: 2px;
    }
    .bal-label {
      font-size: 11px;
      color: #6b7280;
      font-weight: bold;
    }
    .bal-value {
      font-size: 16px;
      font-weight: 900;
      color: #9f1239;
      margin-top: 2px;
    }
    .ftr {
      margin-top: 28px;
      display: flex;
      justify-content: space-between;
      font-size: 12px;
      color: #4b5563;
    }
  </style>
</head>
<body>
  <div class="receipt-sheet">
    <div class="hdr">
      <h1>JALARAM BROKERS (જલારામ બ્રોકર્સ)</h1>
      <p>PAYMENT RECEIPT / પેમેન્ટ પહોંચ (પાવતી)</p>
    </div>
    <table>
      <tr><td class="lbl">Party / Buyer Name:</td><td><strong>${escapeHtml(r.partyName)}</strong></td></tr>
      ${r.partyPhone ? `<tr><td class="lbl">Mobile No:</td><td>${escapeHtml(r.partyPhone)}</td></tr>` : ''}
      <tr><td class="lbl">Payment Date:</td><td>${escapeHtml(r.paymentDate)}</td></tr>
      <tr><td class="lbl">Payment Mode:</td><td>${escapeHtml(r.paymentMode)}</td></tr>
      ${r.referenceNumber ? `<tr><td class="lbl">Reference / UTR:</td><td>${escapeHtml(r.referenceNumber)}</td></tr>` : ''}
      ${r.billNumber ? `<tr><td class="lbl">Bill Number:</td><td>${escapeHtml(r.billNumber)}</td></tr>` : ''}
    </table>
    <div class="amt-box">
      <div>
        <div class="amt-label">AMOUNT RECEIVED (જમા રકમ)</div>
        <div class="amt-value">₹ ${amountFormatted}</div>
      </div>
      <div style="text-align:right;">
        <div class="bal-label">NEW BALANCE (બાકી રકમ)</div>
        <div class="bal-value">₹ ${balanceFormatted}</div>
      </div>
    </div>
    <div class="ftr">
      <span>Jalaram Brokers, Anand</span>
      <span>Authorized Signatory</span>
    </div>
  </div>
  ${autoPrint ? '<script>window.onload = function() { window.print(); }</script>' : ''}
</body>
</html>`;
};

export const downloadPaymentReceiptPdf = async (r: PaymentReceiptPdfData): Promise<string> => {
  const html = buildPaymentReceiptHtml(r, false);
  const fileName = `Payment_Receipt_${sanitizeFilePart(r.partyName)}_${sanitizeFilePart(r.paymentDate)}.pdf`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.left = '-9999px';
  iframe.style.top = '0';
  iframe.style.width = '760px';
  iframe.style.height = '1000px';
  iframe.style.opacity = '0';
  iframe.style.pointerEvents = 'none';
  document.body.appendChild(iframe);

  try {
    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) {
      throw new Error('Unable to initialize PDF renderer');
    }
    doc.open();
    doc.write(html);
    doc.close();

    await new Promise((resolve) => setTimeout(resolve, 120));

    const sheetEl = (doc.querySelector('.receipt-sheet') as HTMLElement | null) || doc.body;
    const canvas = await html2canvas(sheetEl, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
      logging: false,
    });

    const imgData = canvas.toDataURL('image/png');
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });

    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const margin = 14;
    const maxW = pageWidth - margin * 2;
    const maxH = pageHeight - margin * 2;

    const ratio = Math.min(maxW / canvas.width, maxH / canvas.height);
    const renderW = canvas.width * ratio;
    const renderH = canvas.height * ratio;
    const offsetX = (pageWidth - renderW) / 2;

    pdf.addImage(imgData, 'PNG', offsetX, margin, renderW, renderH, undefined, 'FAST');
    pdf.save(fileName);
    return fileName;
  } finally {
    document.body.removeChild(iframe);
  }
};

export const printPaymentReceipt = (r: PaymentReceiptPdfData): void => {
  const win = window.open('', '_blank', 'width=760,height=600');
  if (!win) return;
  win.document.write(buildPaymentReceiptHtml(r, true));
  win.document.close();
};
