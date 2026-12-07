import JSZip from 'jszip';
import { Transaction, UserProfile } from '../types';
import { Capacitor } from '@capacitor/core';
import { saveAndShareFileNative } from './capacitorNative';

/**
 * Escape untrusted strings before interpolating them into generated HTML
 * reports. All user-controlled fields (counterparty, category, profile name,
 * case number, agency name, file names, image URLs) pass through here so that
 * markup injected into a transaction cannot execute in the report viewer,
 * print window, or PDF renderer.
 */
export function escapeHtml(value: unknown): string {
  return String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string)
  );
}

/**
 * CSV-safe field encoding: always quotes, doubles embedded quotes, and
 * neutralizes spreadsheet formula injection by prefixing a leading apostrophe
 * (Excel/LibreOffice text marker) to fields that begin with =, +, -, @, tab,
 * or CR.
 */
function csvField(value: unknown): string {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

/**
 * Only allow inline image sources that cannot break out of the src attribute
 * or execute script: data:image/* and http(s) URLs. Anything else is dropped.
 */
function safeImageSrc(url: string | undefined | null): string {
  if (!url) return '';
  if (/^data:image\//i.test(url) || /^https?:\/\//i.test(url)) return escapeHtml(url);
  return '';
}

/** Locale date label that degrades gracefully for malformed stored dates. */
function formatDateLabel(dateStr: string): string {
  const d = new Date(dateStr);
  return isNaN(d.getTime()) ? String(dateStr || '—') : d.toLocaleDateString('en-US');
}

export function generateLedgerCSV(transactions: Transaction[]): string {
  const headers = [
    'Transaction ID',
    'Date',
    'Type',
    'Amount (USD)',
    'Merchant / Counterparty',
    'Category',
    'IRS Schedule C Line',
    'Payment Method',
    'Account Reference',
    'Proof Status',
    'Receipt File',
    'Tax Classification',
    'Memo Notes'
  ];

  const rows = transactions.map((t) => [
    csvField(t.id),
    csvField(t.date),
    csvField(t.type.toUpperCase()),
    csvField(t.amount.toFixed(2)),
    csvField(t.counterparty),
    csvField(t.category),
    csvField(t.categoryLine || (t.type === 'income' ? 'Gross Receipts (Line 1)' : 'General Expense')),
    csvField(t.paymentMethod.toUpperCase()),
    csvField(t.accountLabel),
    csvField(t.hasReceipt ? 'VAULTED & AUDIT-READY' : 'UNRECONCILED (MISSING PROOF)'),
    csvField(t.receipt ? t.receipt.fileName : 'N/A'),
    csvField(t.taxTag || 'Standard'),
    csvField(t.memo)
  ]);

  return [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
}

export async function downloadFile(filename: string, content: Blob | string, mimeType = 'text/csv;charset=utf-8;') {
  const blob = typeof content === 'string' ? new Blob([content], { type: mimeType }) : content;

  if (Capacitor.isNativePlatform()) {
    await saveAndShareFileNative(blob, filename, 'Tax Export', 'Here is your exported tax document.');
    return;
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Revoke asynchronously: some browsers cancel an in-flight download if the
  // object URL is revoked synchronously right after the click.
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

/** Expense-only proof rate, matching the auditReadiness metric in LedgerContext. */
function expenseProofStats(transactions: Transaction[]) {
  const expenses = transactions.filter((t) => t.type === 'expense');
  const vaulted = expenses.filter((t) => t.hasReceipt).length;
  const readiness = expenses.length > 0 ? Math.round((vaulted / expenses.length) * 100) : 100;
  return { expenseCount: expenses.length, vaulted, readiness };
}

export async function generateTaxBundleZip(
  transactions: Transaction[],
  grossIncome: number,
  totalExpenses: number,
  netProfit: number,
  userProfile?: UserProfile | null,
  taxYear = '2027'
): Promise<Blob> {
  const zip = new JSZip();

  // 1. Add complete Ledger CSV
  const csvContent = generateLedgerCSV(transactions);
  zip.file(`Schedule_C_Ledger_${taxYear}.csv`, csvContent);

  // Real integrity digest of the ledger CSV (SHA-256 via Web Crypto).
  let ledgerCsvSha256 = 'unavailable';
  try {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(csvContent));
    ledgerCsvSha256 = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    console.warn('[LedgerLens] crypto.subtle unavailable; manifest digest omitted');
  }

  const { expenseCount, vaulted, readiness } = expenseProofStats(transactions);

  // 2. Add Schedule C Summary text report
  const summaryContent = `=====================================================
LEDGERLENS TAX YEAR ${taxYear} (Q1-Q4) IRS SCHEDULE C AUDIT SUMMARY
=====================================================
Generated: ${new Date().toISOString()}
Taxpayer: ${userProfile?.name || 'User'} (${userProfile?.businessName || 'Business'})
Reconciliation Standard: Double-Entry Accrual / Cash Modified
Audit Readiness (expenses with photo proof): ${readiness}%

[INCOME BREAKDOWN]
Gross Operating Income: $${grossIncome.toLocaleString('en-US', { minimumFractionDigits: 2 })}

[EXPENSES & DEDUCTIONS ALLOCATION]
Total Deductible Expenses: $${totalExpenses.toLocaleString('en-US', { minimumFractionDigits: 2 })}

[NET TAXABLE PROFIT]
Schedule C Net Profit (Line 31): $${netProfit.toLocaleString('en-US', { minimumFractionDigits: 2 })}
Recommended Estimated Tax Reserve (25%): $${Math.max(0, netProfit * 0.25).toLocaleString('en-US', { minimumFractionDigits: 2 })}
- Self-Employment Tax (15.3%): $${(netProfit * 0.153).toLocaleString('en-US', { minimumFractionDigits: 2 })}
- Federal & State Estimated (9.7%): $${(netProfit * 0.097).toLocaleString('en-US', { minimumFractionDigits: 2 })}

[AUDIT EVIDENCE LEDGER]
Total Logged Transactions: ${transactions.length}
Expenses With Attached Photo Proof: ${vaulted} of ${expenseCount}
Unreconciled Pending Proof: ${expenseCount - vaulted}

=====================================================
Generated locally by LedgerLens from records entered by the user.
This export is not an IRS filing and has not been reviewed by the IRS.
`;
  zip.file('IRS_Schedule_C_Summary.txt', summaryContent);

  // 3. Integrity manifest (real SHA-256 digest of the ledger CSV)
  const manifest = {
    app: 'LedgerLens',
    version: '2027.1',
    timestamp: new Date().toISOString(),
    taxYear: parseInt(taxYear) || 2027,
    status: 'User-generated export - verify before filing',
    reconciledLogsCount: transactions.length,
    vaultedProofCount: vaulted,
    ledgerCsvSha256
  };
  zip.file('Audit_Manifest_Signatures.json', JSON.stringify(manifest, null, 2));

  // 4. Add Full Printable Income Statement & Receipt Proof HTML Report
  const reportHtml = generateSocialServicesReportHTML(
    transactions,
    grossIncome,
    totalExpenses,
    netProfit,
    `CASE-SS-${taxYear}-89421`,
    'County Dept of Social Services',
    userProfile,
    undefined
  );
  zip.file('Income_And_Receipt_Verification_Report.html', reportHtml);

  // 5. Add Receipts Folder with individual image files extracted from local storage database
  const receiptsFolder = zip.folder('Receipts');
  let receiptCounter = 1;

  for (const t of transactions) {
    if (t.receipt && t.receipt.imageUrl) {
      const receipt = t.receipt;
      const cleanMerchant = (t.counterparty || 'Merchant').replace(/[^a-zA-Z0-9_-]/g, '_');
      const dateStr = t.date.replace(/[^0-9-]/g, '');
      const imgUrl = receipt.imageUrl;

      let extension = 'jpg';
      let fileData: string | ArrayBuffer = '';
      let isBase64 = false;

      if (imgUrl.startsWith('data:image/svg+xml')) {
        extension = 'svg';
        if (imgUrl.includes(';base64,')) {
          fileData = imgUrl.split(';base64,')[1];
          isBase64 = true;
        } else {
          fileData = decodeURIComponent(imgUrl.replace(/^data:image\/svg\+xml;utf8,/, ''));
          isBase64 = false;
        }
      } else if (imgUrl.startsWith('data:image/')) {
        const mime = imgUrl.substring(5, imgUrl.indexOf(';'));
        if (mime.includes('png')) extension = 'png';
        else if (mime.includes('webp')) extension = 'webp';
        else extension = 'jpg';

        fileData = imgUrl.split(';base64,')[1] || '';
        isBase64 = true;
      } else if (imgUrl.startsWith('http')) {
        try {
          const resp = await fetch(imgUrl);
          if (resp.ok) {
            fileData = await resp.arrayBuffer();
            isBase64 = false;
          }
        } catch (e) {
          console.warn('Could not fetch receipt image for ZIP bundle', e);
        }
      }

      if (fileData) {
        const fileName = `${dateStr}_${cleanMerchant}_Receipt_${receiptCounter}.${extension}`;
        if (isBase64) {
          receiptsFolder?.file(fileName, fileData as string, { base64: true });
        } else {
          receiptsFolder?.file(fileName, fileData);
        }
        receiptCounter++;
      }
    }
  }

  return await zip.generateAsync({ type: 'blob' });
}

export function generateSocialServicesReportText(
  transactions: Transaction[],
  grossIncome: number,
  totalExpenses: number,
  netProfit: number,
  caseNumber = 'CASE-SS-2026-89421',
  agencyName = 'County Department of Social Services (SNAP / Medicaid / TANF / Housing)',
  userProfile?: UserProfile | null
): string {
  const monthlyGross = (grossIncome / 12).toFixed(2);
  const monthlyExp = (totalExpenses / 12).toFixed(2);
  const monthlyNet = (netProfit / 12).toFixed(2);
  const { expenseCount, vaulted, readiness } = expenseProofStats(transactions);

  return `================================================================================
OFFICIAL SOCIAL SERVICES & PUBLIC ASSISTANCE PROOF OF INCOME REPORT
SELF-EMPLOYMENT EARNINGS & ALLOWABLE EXPENSES ATTESTATION
================================================================================
AGENCY / ISSUING BODY: ${agencyName}
CASE NUMBER / APPLICANT ID: ${caseNumber}
DATE ISSUED: ${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}
REPORTING TAX WINDOW: Tax Year 2026 (Q1 - Q4 Annualized)

--------------------------------------------------------------------------------
1. APPLICANT & BUSINESS INFORMATION
--------------------------------------------------------------------------------
Applicant Name: ${userProfile?.name || 'User'}
Business / Trade Name: ${userProfile?.businessName || 'Business'}
Business Structure: Sole Proprietorship / Single-Member LLC
Accounting Standard: ${userProfile?.accountingMethod || 'Cash / Schedule C'}
Primary Operating Accounts: Commercial Bank Direct Deposit, Cash Inflow, PayPal Merchant

--------------------------------------------------------------------------------
2. ANNUAL & MONTHLY COUNTABLE EARNINGS SUMMARY
--------------------------------------------------------------------------------
Gross Business Revenue (Annual):           $${grossIncome.toLocaleString('en-US', { minimumFractionDigits: 2 })}
Total Allowable Business Expenses:        -$${totalExpenses.toLocaleString('en-US', { minimumFractionDigits: 2 })}
--------------------------------------------------------------------------------
NET SELF-EMPLOYMENT INCOME (ANNUAL):       $${netProfit.toLocaleString('en-US', { minimumFractionDigits: 2 })}
================================================================================
CASEWORKER MONTHLY COUNTABLE INCOME (Divided by 12 months):
  • Average Monthly Gross Revenue:         $${monthlyGross} / month
  • Average Monthly Allowable Expenses:   -$${monthlyExp} / month
  ------------------------------------------------------------------------------
  ★ NET MONTHLY COUNTABLE EARNINGS:        $${monthlyNet} / month

--------------------------------------------------------------------------------
3. ALLOWABLE BUSINESS DEDUCTIONS BREAKDOWN (IRS & Benefit Guidelines)
--------------------------------------------------------------------------------
Per USDA Food and Nutrition Service (FNS) 7 CFR 273.11 and HHS Medicaid Title XIX
regulations, the following ordinary, necessary business costs are deducted:

  TOTAL DEDUCTIBLE OPERATING COSTS:         $${totalExpenses.toLocaleString('en-US', { minimumFractionDigits: 2 })}

--------------------------------------------------------------------------------
4. AUDIT & VERIFICATION TRAIL
--------------------------------------------------------------------------------
Total Transaction Logs Reconciled:        ${transactions.length}
Expense Entries With Photo Proof:          ${vaulted} of ${expenseCount} (${readiness}% verified)
Storage Mode:                             Local Storage

--------------------------------------------------------------------------------
5. APPLICANT SWORN ATTESTATION
--------------------------------------------------------------------------------
"I certify under penalty of perjury under the laws of this State that the foregoing
information regarding my self-employment gross income and allowable operating expenses
is true, correct, and complete to the best of my knowledge. All supporting books, records,
and original receipts are securely maintained in the LedgerLens Photo Vault."

Applicant Signature: _______________________________   Date: __________________

Caseworker Approval: _______________________________   Date: __________________
================================================================================
Generated by LedgerLens Official Tax & Benefits Verification Module
`;
}

export function generateSocialServicesReportHTML(
  transactions: Transaction[],
  grossIncome: number,
  totalExpenses: number,
  netProfit: number,
  caseNumber = 'CASE-SS-2026-89421',
  agencyName = 'County Department of Social Services',
  userProfile?: UserProfile | null,
  programType?: string
): string {
  const monthlyGross = (grossIncome / 12).toFixed(2);
  const monthlyExp = (totalExpenses / 12).toFixed(2);
  const monthlyNet = (netProfit / 12).toFixed(2);
  const { expenseCount, vaulted, readiness } = expenseProofStats(transactions);

  const expensesHtml = transactions
    .filter(t => t.type === 'expense')
    .map(t => {
      const receipt = t.receipt;
      const receiptSrc = safeImageSrc(receipt?.imageUrl);
      return `
        <div style="page-break-inside: avoid; margin-bottom: 25px; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; background: #ffffff;">
          <div style="display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1px solid #f1f5f9; padding-bottom: 10px; margin-bottom: 12px;">
            <div>
              <h4 style="margin: 0 0 4px 0; font-size: 15px; font-weight: bold; color: #0f172a;">${escapeHtml(t.counterparty)}</h4>
              <p style="margin: 0; font-size: 11px; color: #475569;">
                <strong>Date:</strong> ${formatDateLabel(t.date)} &bull;
                <strong>Category:</strong> ${escapeHtml(t.category)} (${escapeHtml(t.categoryLine || 'General Expense')}) &bull;
                <strong>Payment Method:</strong> ${escapeHtml(t.paymentMethod)}
              </p>
            </div>
            <div style="text-align: right;">
              <span style="font-size: 16px; font-weight: bold; color: #ba1a1a;">-$${t.amount.toFixed(2)}</span>
            </div>
          </div>
          ${receipt ? `
          <div style="margin-top: 10px;">
            <p style="margin: 0 0 8px 0; font-size: 11px; font-weight: bold; color: #475569; text-transform: uppercase; letter-spacing: 0.05em;">
              Attached Photo Voucher / Full Receipt Proof (${escapeHtml(receipt.fileName || 'Verified Document')})
            </p>
            ${receiptSrc ? `
            <div style="text-align: center; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px;">
              <img src="${receiptSrc}" style="width: 100%; max-width: 100%; height: auto; max-height: 900px; object-fit: contain; border-radius: 6px; display: block; margin: 0 auto;" alt="Full Size Receipt for ${escapeHtml(t.counterparty)}" />
            </div>
            ` : `
            <div style="margin-top: 10px; padding: 8px 12px; background: #fffbeb; border: 1px dashed #fcd34d; border-radius: 6px;">
              <p style="margin: 0; font-size: 11px; color: #92400e; font-style: italic;">Receipt image source could not be verified and was omitted from this report</p>
            </div>
            `}
          </div>
          ` : `
          <div style="margin-top: 10px; padding: 8px 12px; background: #fef2f2; border: 1px dashed #fca5a5; border-radius: 6px;">
            <p style="margin: 0; font-size: 11px; color: #991b1b; font-style: italic;">No Receipt Photo Attached</p>
          </div>
          `}
        </div>
      `;
    }).join('');

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Social Services Income Verification - ${escapeHtml(userProfile?.name || 'User')}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #0f172a; margin: 40px; font-size: 13px; line-height: 1.5; }
    .header { border-bottom: 2px solid #0f172a; padding-bottom: 15px; margin-bottom: 20px; display: flex; justify-content: space-between; align-items: flex-start; }
    .title { font-size: 18px; font-weight: bold; text-transform: uppercase; color: #0f172a; margin: 0; }
    .subtitle { font-size: 12px; color: #475569; margin-top: 2px; }
    .badge { background: #006c4a; color: white; padding: 4px 10px; border-radius: 9999px; font-size: 11px; font-weight: bold; text-transform: uppercase; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 15px; margin-bottom: 20px; }
    .box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; }
    .box h4 { margin: 0 0 6px 0; font-size: 11px; text-transform: uppercase; color: #64748b; letter-spacing: 0.05em; }
    .highlight-card { background: #eff6ff; border: 1.5px solid #3b82f6; border-radius: 8px; padding: 16px; margin-bottom: 20px; }
    .big-num { font-size: 24px; font-weight: bold; color: #006c4a; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; margin-bottom: 20px; }
    th { text-align: left; padding: 8px; border-bottom: 1.5px solid #cbd5e1; font-size: 11px; text-transform: uppercase; color: #475569; }
    td { padding: 8px; border-bottom: 1px solid #e2e8f0; font-size: 12px; }
    .right { text-align: right; }
    .total-row { font-weight: bold; background: #f8fafc; border-top: 2px solid #0f172a; }
    .signature-area { margin-top: 30px; display: grid; grid-template-columns: 1fr 1fr; gap: 30px; }
    .sig-line { border-bottom: 1px solid #0f172a; height: 35px; margin-bottom: 5px; }
    .footer { margin-top: 40px; padding-top: 10px; border-top: 1px solid #e2e8f0; font-size: 10px; color: #94a3b8; text-align: center; }
    @media print {
      body { margin: 20px; }
      .no-print { display: none; }
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1 class="title">Official Income Verification Statement</h1>
      <p class="subtitle">For Social Services Eligibility: SNAP, Medicaid, TANF, Child Care & Housing Subsidies</p>
    </div>
    <div style="text-align: right;">
      <span class="badge">Official Proof of Income</span>
      <p style="margin: 6px 0 0; font-size: 11px; color: #64748b;">Case Ref: <strong>${escapeHtml(caseNumber)}</strong></p>
    </div>
  </div>

  <div class="grid">
    <div class="box">
      <h4>Applicant & Case Details</h4>
      <p style="margin: 2px 0;"><strong>${escapeHtml(userProfile?.name || 'User')}</strong> (Sole Proprietor)</p>
      <p style="margin: 2px 0;">${escapeHtml(userProfile?.businessName || 'Business')}</p>
      <p style="margin: 2px 0;">Tax Period: 2026 Annual (Q1 - Q4)</p>
    </div>
    <div class="box">
      <h4>Receiving Social Services Agency</h4>
      <p style="margin: 2px 0;"><strong>${escapeHtml(agencyName)}</strong></p>
      ${programType ? `<p style="margin: 2px 0;">Program: <strong>${escapeHtml(programType)}</strong></p>` : ''}
      <p style="margin: 2px 0;">Caseworker Verification Portal</p>
      <p style="margin: 2px 0;">Generated: ${new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</p>
    </div>
  </div>

  <div class="highlight-card">
    <h4 style="margin: 0 0 6px 0; text-transform: uppercase; font-size: 11px; color: #1e40af; letter-spacing: 0.05em;">Monthly Countable Self-Employment Income</h4>
    <div style="display: flex; justify-content: space-between; align-items: baseline;">
      <div>
        <div class="big-num">$${monthlyNet} <span style="font-size: 14px; font-weight: normal; color: #475569;">/ month</span></div>
        <div style="font-size: 11px; color: #475569; margin-top: 4px;">Gross revenue less standard allowable operating deductions divided over 12-month period</div>
      </div>
      <div style="text-align: right;">
        <span style="font-weight: 600; color: #0f172a;">Annual Net: $${netProfit.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
      </div>
    </div>
  </div>

  <h3 style="font-size: 13px; font-weight: bold; margin: 20px 0 8px;">Annual Income & Allowable Deductions Schedule</h3>
  <table>
    <thead>
      <tr>
        <th>Category / IRS Line Allocation</th>
        <th>Description / Benefit Standard</th>
        <th class="right">Annual Amount</th>
        <th class="right">Monthly Avg</th>
      </tr>
    </thead>
    <tbody>
      <tr style="background: #f0fdf4;">
        <td><strong>Gross Operating Receipts (Line 1)</strong></td>
        <td>Client payments, retainer inflows</td>
        <td class="right" style="color: #006c4a; font-weight: 600;">+$${grossIncome.toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
        <td class="right" style="color: #006c4a;">+$${monthlyGross}</td>
      </tr>
      <tr class="total-row">
        <td colspan="2">TOTAL ALLOWABLE OPERATING EXPENSES</td>
        <td class="right" style="color: #ba1a1a;">-$${totalExpenses.toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
        <td class="right" style="color: #ba1a1a;">-$${monthlyExp}</td>
      </tr>
      <tr class="total-row" style="background: #f1f5f9; font-size: 13px;">
        <td colspan="2">COUNTABLE NET PROFIT FOR BENEFIT DETERMINATION</td>
        <td class="right" style="color: #006c4a;">$${netProfit.toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
        <td class="right" style="color: #006c4a;">$${monthlyNet}</td>
      </tr>
    </tbody>
  </table>

  <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; margin-bottom: 20px;">
    <h4 style="margin: 0 0 4px 0; font-size: 11px; text-transform: uppercase; color: #64748b;">Verification & Audit Proof</h4>
    <p style="margin: 0; font-size: 11px; color: #475569;">
      This statement is generated locally by LedgerLens from user-entered records. ${vaulted} of ${expenseCount} expense entries have digital photo vouchers attached (${readiness}% verified).
    </p>
  </div>

  <div class="signature-area">
    <div>
      <div class="sig-line"></div>
      <p style="margin: 0; font-size: 11px;"><strong>${escapeHtml(userProfile?.name || 'User')}</strong> (Self-Employed Applicant)</p>
      <p style="margin: 0; font-size: 10px; color: #64748b;">Date: ${new Date().toLocaleDateString('en-US')}</p>
    </div>
    <div>
      <div class="sig-line"></div>
      <p style="margin: 0; font-size: 11px;"><strong>Caseworker / Agency Representative</strong></p>
      <p style="margin: 0; font-size: 10px; color: #64748b;">Agency Stamp & Approval</p>
    </div>
  </div>

  <div class="footer">
    LedgerLens Document Engine • Form DSS-SEV-2026
  </div>

  ${expensesHtml ? `
  <div style="page-break-before: always; margin-top: 40px;">
    <h2 class="title" style="margin-bottom: 20px;">Expense Details & Receipts</h2>
    ${expensesHtml}
  </div>
  ` : ''}
</body>
</html>`;
}