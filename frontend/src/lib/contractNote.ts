import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { formatWhatsAppUrl } from '@/lib/utils';
import { Contact, Deal, Product } from '@/types';

export interface ContractNoteOptions {
  deal: Deal;
  buyer?: Contact | null;
  mill?: Contact | null;
  product?: Product | null;
}

export interface ShareContractNoteOptions extends ContractNoteOptions {
  phone?: string;
  message?: string;
}

const escapeHtml = (value: unknown): string => {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

const resolveContractNoteHtml = ({ deal, buyer, mill, product }: ContractNoteOptions) => {
  const buyerName = buyer?.name || deal.buyer_contact_name || deal.buyer_name || '';
  const buyerCity = buyer?.city || deal.buyer_city || '';
  const buyerMobile =
    buyer?.mobile_1 ||
    buyer?.phone_office_1 ||
    deal.buyer_mobile ||
    'N/A';
  const buyerGst = buyer?.gst_no || deal.buyer_gst || 'N/A';
  const buyerAddress = [buyer?.address || deal.buyer_address, buyer?.area, buyerCity]
    .filter(Boolean)
    .join(', ');

  const millName = mill?.name || deal.company_contact_name || deal.seller_name || '';
  const millMobile =
    mill?.mobile_1 ||
    mill?.phone_office_1 ||
    deal.company_mobile ||
    'N/A';
  const millGst = mill?.gst_no || deal.company_gst || 'N/A';

  const prodName = product?.name || deal.product_name_display || deal.product_name || '';
  const packaging = deal.packaging || product?.packaging_type || '';
  const productNotes = (product?.notes || deal.product_notes || '').trim();

  const rawRateType = product?.rate_type || deal.product_rate_type;
  const xfactoryRateNum = Number(product?.xfactory_rate ?? deal.product_xfactory_rate ?? 0);
  const forRateNum = Number(product?.for_rate ?? deal.product_for_rate ?? 0);

  let rateTypeLabel = '';
  if (rawRateType === 'EX_FACTORY' || (!rawRateType && xfactoryRateNum > 0 && forRateNum === 0)) {
    rateTypeLabel = 'Ex-Factory Rate (મીલ રેટ)';
  } else if (rawRateType === 'FOR' || (!rawRateType && forRateNum > 0 && xfactoryRateNum === 0)) {
    rateTypeLabel = 'F.O.R. Rate (પહોંચ રેટ)';
  } else if (xfactoryRateNum > 0 && Number(deal.rate) === xfactoryRateNum) {
    rateTypeLabel = 'Ex-Factory Rate (મીલ રેટ)';
  } else if (forRateNum > 0 && Number(deal.rate) === forRateNum) {
    rateTypeLabel = 'F.O.R. Rate (પહોંચ રેટ)';
  }

  const vatav = deal.vatav_percent ?? 0;
  const vatavType = deal.vatav_type || product?.vatav_type || deal.product_vatav_type || 'PERCENT';
  const vatavLabel = vatavType === 'PER_BAG' ? 'Vatav (₹ / Bag):' : 'Vatav (%):';
  const vatavFormatted = vatavType === 'PER_BAG' ? `₹ ${vatav} / Bag` : `${vatav}%`;
  const grossVal = deal.gross_amount
    ? Number(deal.gross_amount)
    : Number(deal.rate) * Number(deal.quantity);
  const gross = Number.isFinite(grossVal)
    ? grossVal.toLocaleString('en-IN', { maximumFractionDigits: 2 })
    : '0';

  const safeDealNo = String(deal.deal_number || 'SAUDA').replace(/[^a-zA-Z0-9_-]/g, '-');
  const fileName = `Contract-Note-${safeDealNo}.pdf`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Contract Note - ${escapeHtml(deal.deal_number)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: 'Segoe UI', Arial, sans-serif;
      padding: 20px;
      margin: 0;
      color: #0f172a;
      background: #ffffff;
    }
    .sheet {
      max-width: 740px;
      margin: 0 auto;
      border: 2px solid #0B3B24;
      border-radius: 12px;
      overflow: hidden;
      background: #ffffff;
    }
    .header {
      background: linear-gradient(135deg, #0B3B24 0%, #14532D 100%);
      color: #ffffff;
      padding: 16px 22px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 14px;
    }
    .logo-badge {
      width: 50px;
      height: 50px;
      border-radius: 12px;
      background: linear-gradient(135deg, #fbbf24 0%, #f59e0b 55%, #d97706 100%);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      border: 1px solid rgba(253, 230, 138, 0.5);
    }
    .brand-text h1 {
      margin: 0;
      font-size: 20px;
      letter-spacing: 0.6px;
      color: #ffffff;
    }
    .brand-text .sub {
      margin: 2px 0 0;
      font-size: 11px;
      color: #fde68a;
      font-weight: 600;
    }
    .brand-text .meta {
      margin: 4px 0 0;
      font-size: 10.5px;
      color: #d1fae5;
      line-height: 1.4;
    }
    .doc-badge {
      text-align: right;
      flex-shrink: 0;
    }
    .doc-badge .title {
      display: inline-block;
      background: rgba(255, 255, 255, 0.14);
      border: 1px solid rgba(253, 230, 138, 0.45);
      color: #fef3c7;
      padding: 5px 10px;
      border-radius: 8px;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.5px;
      text-transform: uppercase;
    }
    .doc-badge .guj {
      margin-top: 4px;
      font-size: 11px;
      color: #d1fae5;
    }
    .content {
      padding: 18px 22px;
    }
    .top-meta {
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 10px 14px;
      margin-bottom: 14px;
      font-size: 12.5px;
    }
    .top-meta strong {
      color: #0B3B24;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12.5px;
    }
    td {
      padding: 7px 10px;
      border-bottom: 1px solid #e5e7eb;
      vertical-align: top;
    }
    td.lbl {
      font-weight: 700;
      color: #334155;
      width: 34%;
      background: #f8fafc;
    }
    .rate-pill {
      display: inline-block;
      margin-left: 8px;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      background: #ecfdf5;
      color: #065f46;
      border: 1px solid #a7f3d0;
    }
    .terms-box {
      margin-top: 16px;
      padding: 12px 14px;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
    }
    .terms-box h3 {
      margin: 0 0 8px;
      font-size: 12.5px;
      color: #0B3B24;
      text-transform: uppercase;
      letter-spacing: 0.4px;
    }
    .terms-box ol {
      margin: 0;
      padding-left: 18px;
      font-size: 11px;
      line-height: 1.5;
      color: #334155;
    }
    .terms-box li {
      margin-bottom: 4px;
    }
    .ftr {
      margin-top: 22px;
      padding-top: 12px;
      border-top: 1px dashed #cbd5e1;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      font-size: 11.5px;
      color: #475569;
    }
    .sign-line {
      text-align: right;
    }
    .sign-line .line {
      display: inline-block;
      width: 170px;
      border-top: 1px solid #334155;
      margin-bottom: 4px;
    }
    @media print {
      body { padding: 0; }
      .sheet { border-width: 1.5px; }
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div class="brand">
        <div class="logo-badge">
          <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 22v-9" />
            <path d="M12 13a5 5 0 0 1 5-5c0 3-2 5-5 5Z" fill="#ffffff" fill-opacity="0.4" />
            <path d="M12 9a5 5 0 0 0-5-5c0 3 2 5 5 5Z" fill="#ffffff" fill-opacity="0.4" />
            <path d="M12 6a3 3 0 0 1 3-3c0 2-1 3-3 3Z" fill="#ffffff" fill-opacity="0.7" />
          </svg>
        </div>
        <div class="brand-text">
          <h1>JALARAM BROKERS (જલારામ બ્રોકર્સ)</h1>
          <div class="sub">Cattle Feed &amp; Oil Cake Commission Brokers (Fatak Dalal)</div>
          <div class="meta">
            Ahmedabad, Gujarat &bull; Web: www.jalarambroker.com &bull; Email: admin@jalarambroker.com
          </div>
        </div>
      </div>
      <div class="doc-badge">
        <div class="title">Contract Note</div>
        <div class="guj">સોદા પાકી ચિઠ્ઠી</div>
      </div>
    </div>

    <div class="content">
      <div class="top-meta">
        <span>Sauda No: <strong>${escapeHtml(deal.deal_number)}</strong></span>
        <span>Date: <strong>${escapeHtml(deal.date)}</strong></span>
        ${deal.mill_order_number ? `<span>Mill Order: <strong>${escapeHtml(deal.mill_order_number)}</strong></span>` : ''}
      </div>

      <table>
        <tr>
          <td class="lbl">Mill / Supplier (Seller):</td>
          <td><strong>${escapeHtml(millName)}</strong></td>
        </tr>
        <tr>
          <td class="lbl">Seller Mobile No:</td>
          <td><strong>${escapeHtml(millMobile)}</strong></td>
        </tr>
        <tr>
          <td class="lbl">Seller GST No:</td>
          <td><strong>${escapeHtml(millGst)}</strong></td>
        </tr>
        <tr>
          <td class="lbl">Buyer Party:</td>
          <td><strong>${escapeHtml(buyerName)}${buyerCity ? ` (${escapeHtml(buyerCity)})` : ''}</strong></td>
        </tr>
        <tr>
          <td class="lbl">Buyer Mobile No:</td>
          <td><strong>${escapeHtml(buyerMobile)}</strong></td>
        </tr>
        ${buyerAddress ? `<tr><td class="lbl">Buyer Address:</td><td>${escapeHtml(buyerAddress)}</td></tr>` : ''}
        <tr>
          <td class="lbl">Buyer GST No:</td>
          <td><strong>${escapeHtml(buyerGst)}</strong></td>
        </tr>
        <tr>
          <td class="lbl">Product / Commodity:</td>
          <td><strong>${escapeHtml(prodName)}</strong>${packaging ? ` (${escapeHtml(packaging)})` : ''}</td>
        </tr>
        ${productNotes ? `<tr><td class="lbl">Product Notes (નોંધ):</td><td style="white-space:pre-line;">${escapeHtml(productNotes)}</td></tr>` : ''}
        <tr>
          <td class="lbl">Quantity:</td>
          <td><strong>${escapeHtml(deal.quantity)} ${escapeHtml(deal.quantity_unit || 'BAG')}</strong></td>
        </tr>
        <tr>
          <td class="lbl">Rate:</td>
          <td>
            <strong>₹ ${escapeHtml(deal.rate)} / ${escapeHtml(deal.rate_unit || 'BAG')}</strong>
            ${rateTypeLabel ? `<span class="rate-pill">${escapeHtml(rateTypeLabel)}</span>` : ''}
          </td>
        </tr>
        <tr>
          <td class="lbl">${escapeHtml(vatavLabel)}</td>
          <td><strong>${escapeHtml(vatavFormatted)}</strong></td>
        </tr>
        <tr>
          <td class="lbl">Gross Amount:</td>
          <td><strong>₹ ${escapeHtml(gross)}</strong></td>
        </tr>
      </table>

      <div class="terms-box">
        <h3>Terms and Conditions</h3>
        <ol>
          <li><strong>Brokerage Rate:</strong> Brokerage (commission) will apply as agreed upon.</li>
          <li><strong>Dispute and Claim Resolution:</strong> We hold full authority to resolve all claims and disputes amicably, making the decision equally binding on both the buyer and the seller.</li>
          <li><strong>Dispatch and Terms:</strong> The traded goods must be dispatched on time and strictly according to the agreed terms.</li>
          <li><strong>Trade Cancellation:</strong> If any trade is canceled due to time limits, loading conditions, any government restrictions, or any reason beyond our control, our commission will still be charged as usual.</li>
          <li><strong>Payment Liability:</strong> We fall under the category of a commission broker (Fatak Dalal); therefore, we bear no financial responsibility or liability whatsoever for the seller's payment.</li>
          <li><strong>Acceptance of Terms:</strong> Both the Buyer and the Seller agree to all our above terms and conditions. If you do not agree with these conditions, please reply to this contract note immediately upon receiving it with a message stating: &ldquo;We do not agree with your conditions.&rdquo; Otherwise, this trade and its terms will be considered accepted by you.</li>
        </ol>
      </div>

      <div class="ftr">
        <span>Generated by Jalaram Brokers CRM &bull; www.jalarambroker.com</span>
        <div class="sign-line">
          <div class="line"></div><br />
          <span>Authorized Signatory (Jalaram Brokers)</span>
        </div>
      </div>
    </div>
  </div>
</body>
</html>`;

  return { html, fileName };
};

export const printContractNote = (options: ContractNoteOptions): void => {
  const { html } = resolveContractNoteHtml(options);
  const printableHtml = html.replace(
    '</body>',
    '<script>window.onload = function() { window.print(); };</script></body>'
  );
  const win = window.open('', '_blank', 'width=860,height=780');
  if (!win) return;
  win.document.write(printableHtml);
  win.document.close();
};

export const generateContractNotePdfBlob = async (
  options: ContractNoteOptions
): Promise<{ blob: Blob; fileName: string }> => {
  const { html, fileName } = resolveContractNoteHtml(options);

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.left = '-9999px';
  iframe.style.top = '0';
  iframe.style.width = '820px';
  iframe.style.height = '1200px';
  iframe.style.border = '0';
  iframe.style.opacity = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  try {
    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) {
      throw new Error('Unable to initialize PDF renderer');
    }
    doc.open();
    doc.write(html);
    doc.close();

    // Wait briefly for fonts/SVG layout to settle
    await new Promise((resolve) => setTimeout(resolve, 120));

    const sheetEl = (doc.querySelector('.sheet') as HTMLElement | null) || doc.body;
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
    const margin = 10;
    const maxW = pageWidth - margin * 2;
    const maxH = pageHeight - margin * 2;

    const ratio = Math.min(maxW / canvas.width, maxH / canvas.height);
    const renderW = canvas.width * ratio;
    const renderH = canvas.height * ratio;
    const offsetX = (pageWidth - renderW) / 2;

    pdf.addImage(imgData, 'PNG', offsetX, margin, renderW, renderH, undefined, 'FAST');
    const blob = pdf.output('blob');
    return { blob, fileName };
  } finally {
    document.body.removeChild(iframe);
  }
};

const triggerBlobDownload = (blob: Blob, fileName: string): void => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const downloadContractNotePdf = async (options: ContractNoteOptions): Promise<string> => {
  const { blob, fileName } = await generateContractNotePdfBlob(options);
  triggerBlobDownload(blob, fileName);
  return fileName;
};

export const shareContractNoteOnWhatsApp = async ({
  phone,
  message,
  ...noteOptions
}: ShareContractNoteOptions): Promise<'shared' | 'downloaded_and_opened'> => {
  const { blob, fileName } = await generateContractNotePdfBlob(noteOptions);
  const pdfFile = new File([blob], fileName, { type: 'application/pdf' });

  const nav = navigator as Navigator & {
    canShare?: (data: ShareData) => boolean;
  };

  if (typeof nav.share === 'function' && (!nav.canShare || nav.canShare({ files: [pdfFile] }))) {
    try {
      await nav.share({
        files: [pdfFile],
        title: `Contract Note - ${noteOptions.deal.deal_number}`,
        text: message || `Contract Note for Sauda ${noteOptions.deal.deal_number}`,
      });
      return 'shared';
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        throw err;
      }
      // Fall through to download + wa.me fallback if native share fails
    }
  }

  triggerBlobDownload(blob, fileName);

  if (phone) {
    window.open(formatWhatsAppUrl(phone, message), '_blank');
  } else if (message && navigator.clipboard) {
    await navigator.clipboard.writeText(message);
  }

  return 'downloaded_and_opened';
};
