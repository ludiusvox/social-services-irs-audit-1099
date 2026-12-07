import React, { useState, useRef } from 'react';
import { useLedger } from '../context/LedgerContext';
import { downloadFile, generateLedgerCSV, generateTaxBundleZip, generateSocialServicesReportHTML, escapeHtml } from '../utils/taxExport';
import { importTransactionsFromZip } from '../utils/importZip';

export const TaxAnalyticsScreen: React.FC = () => {
  const {
    grossIncome,
    cashIncome,
    paypalIncome,
    totalExpenses,
    netProfit,
    allocatedTaxReserve,
    allocateReserve,
    transactions,
    importTransactions,
    auditReadinessPercent,
    vaultedCount,
    unreconciledCount,
    setIsShareCpaOpen,
    setIsSocialServicesOpen,
    setActiveScreen,
    showToast,
    userProfile,
  } = useLedger();

  const [selectedPeriod, setSelectedPeriod] = useState('Tax Year 2027 (Q1–Q4)');
  const [isDownloadingZip, setIsDownloadingZip] = useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [isDownloadingCsv, setIsDownloadingCsv] = useState(false);
  const [isDownloadingSocial, setIsDownloadingSocial] = useState(false);
  const [isPeriodMenuOpen, setIsPeriodMenuOpen] = useState(false);
  const [isImporting, setIsImporting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeTaxYear = selectedPeriod.includes('2026') ? '2026' : '2027';

  const periodTransactions = React.useMemo(() => {
    if (selectedPeriod.includes('2027')) {
      if (selectedPeriod.includes('Q1 2027')) return transactions.filter(t => t.date >= '2027-01-01' && t.date <= '2027-03-31');
      if (selectedPeriod.includes('Q2 2027')) return transactions.filter(t => t.date >= '2027-04-01' && t.date <= '2027-06-30');
      if (selectedPeriod.includes('Q3 2027')) return transactions.filter(t => t.date >= '2027-07-01' && t.date <= '2027-09-30');
      if (selectedPeriod.includes('Q4 2027')) return transactions.filter(t => t.date >= '2027-10-01' && t.date <= '2027-12-31');
      const txs2027 = transactions.filter(t => t.date.startsWith('2027'));
      return txs2027.length > 0 ? txs2027 : transactions;
    }
    if (selectedPeriod.includes('2026')) {
      if (selectedPeriod.includes('Q1 2026')) return transactions.filter(t => t.date >= '2026-01-01' && t.date <= '2026-03-31');
      if (selectedPeriod.includes('Q2 2026')) return transactions.filter(t => t.date >= '2026-04-01' && t.date <= '2026-06-30');
      if (selectedPeriod.includes('Q3 2026')) return transactions.filter(t => t.date >= '2026-07-01' && t.date <= '2026-09-30');
      if (selectedPeriod.includes('Q4 2026')) return transactions.filter(t => t.date >= '2026-10-01' && t.date <= '2026-12-31');
      const txs2026 = transactions.filter(t => t.date.startsWith('2026'));
      return txs2026.length > 0 ? txs2026 : transactions;
    }
    return transactions;
  }, [transactions, selectedPeriod]);

  const handleImportZip = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setIsImporting(true);
      try {
        const importedTxs = await importTransactionsFromZip(file);
        if (importedTxs.length > 0) {
          importTransactions(importedTxs);
        } else {
          showToast('No valid transactions found in zip archive', 'warning');
        }
      } catch (err: any) {
        console.error('Failed to import ZIP bundle:', err);
        showToast(err.message || 'Failed to import ZIP archive', 'warning');
      } finally {
        setIsImporting(false);
        if (e.target) e.target.value = '';
      }
    }
  };

  const expenses = periodTransactions.filter(t => t.type === 'expense');
  const reserveNeeded = Math.max(0, netProfit * 0.25);

  const line27a = expenses.filter(t => t.categoryLine === 'Line 27a').reduce((acc, t) => acc + t.amount, 0);
  const line9 = expenses.filter(t => t.categoryLine === 'Line 9').reduce((acc, t) => acc + t.amount, 0);
  const line18 = expenses.filter(t => t.categoryLine === 'Line 18').reduce((acc, t) => acc + t.amount, 0);
  const line22 = expenses.filter(t => t.categoryLine === 'Line 22').reduce((acc, t) => acc + t.amount, 0);
  const line24b = expenses.filter(t => t.categoryLine === 'Line 24b').reduce((acc, t) => acc + t.amount, 0);

  const otherExpenses = expenses.filter(t => !['Line 27a', 'Line 9', 'Line 18', 'Line 22', 'Line 24b'].includes(t.categoryLine || ''));
  const otherSum = otherExpenses.reduce((acc, t) => acc + t.amount, 0);

  const getPercent = (val: number) => totalExpenses > 0 ? Math.round((val / totalExpenses) * 100) : 0;

  const line27aPct = getPercent(line27a);
  const line9Pct = getPercent(line9);
  const line18Pct = getPercent(line18);
  const line22Pct = getPercent(line22);
  const line24bPct = getPercent(line24b);
  const otherPct = getPercent(otherSum);

  const handleDownloadZip = async () => {
    setIsDownloadingZip(true);
    try {
      const zipBlob = await generateTaxBundleZip(
        periodTransactions,
        grossIncome,
        totalExpenses,
        netProfit,
        userProfile,
        activeTaxYear
      );
      const sizeMb = (zipBlob.size / (1024 * 1024)).toFixed(1);
      const sizeDisplay = zipBlob.size >= 1024 * 1024 ? `${sizeMb} MB` : `${Math.round(zipBlob.size / 1024)} KB`;
      downloadFile(`LedgerLens_TaxBundle_${activeTaxYear}.zip`, zipBlob, 'application/zip');
      showToast(`Complete Tax Bundle ZIP downloaded (${sizeDisplay})`, 'archive');
    } catch (e) {
      showToast('Tax bundle export failed - see console for details', 'error');
    } finally {
      setIsDownloadingZip(false);
    }
  };

  const handleDownloadPdf = () => {
    setIsDownloadingPdf(true);
    setTimeout(() => {
      setIsDownloadingPdf(false);
      // Trigger Schedule C Summary statement
      const summaryText = `LEDGERLENS TAX YEAR ${activeTaxYear} IRS SCHEDULE C OFFICIAL ALLOCATIONS
=============================================================
Taxpayer: ${escapeHtml(userProfile?.name || 'User')} (${escapeHtml(userProfile?.businessName || 'Business')})
Tax Period: ${selectedPeriod}
Status: User-reconciled ledger (not an IRS filing)

PART I: INCOME
Line 1: Gross receipts or sales: $${grossIncome.toLocaleString('en-US', { minimumFractionDigits: 2 })}
- Inflow Cash: $${cashIncome.toLocaleString('en-US', { minimumFractionDigits: 2 })}
- Inflow PayPal/Merchant: $${paypalIncome.toLocaleString('en-US', { minimumFractionDigits: 2 })}
Line 3: Gross profit: $${grossIncome.toLocaleString('en-US', { minimumFractionDigits: 2 })}

PART II: EXPENSES
Line 9:   Car & Travel: $${line9.toLocaleString('en-US', { minimumFractionDigits: 2 })}
Line 18:  Office Expense (Software): $${line18.toLocaleString('en-US', { minimumFractionDigits: 2 })}
Line 22:  Supplies: $${line22.toLocaleString('en-US', { minimumFractionDigits: 2 })}
Line 24b: Deductible Meals (50%): $${line24b.toLocaleString('en-US', { minimumFractionDigits: 2 })}
Line 27a: Other Expenses (Equipment & Hardware): $${line27a.toLocaleString('en-US', { minimumFractionDigits: 2 })}
Line 28:  Total Expenses: $${totalExpenses.toLocaleString('en-US', { minimumFractionDigits: 2 })}

PART III: NET PROFIT
Line 31: Net Profit: $${netProfit.toLocaleString('en-US', { minimumFractionDigits: 2 })}
Estimated Safe Harbor Tax Reserve (25%): $${Math.max(0, netProfit * 0.25).toLocaleString('en-US', { minimumFractionDigits: 2 })}
Audit Readiness: ${auditReadinessPercent}% (${vaultedCount} Verified Photo Proofs)
`;
      const htmlContent = `<!DOCTYPE html><html><head><title>Schedule C Summary ${activeTaxYear}</title></head><body style="font-family: monospace; white-space: pre-wrap; padding: 20px;">${summaryText}</body></html>`;
      downloadFile(`IRS_Schedule_C_Summary_${activeTaxYear}.html`, htmlContent, 'text/html');
      showToast('Schedule C statement exported', 'picture_as_pdf');
    }, 800);
  };

  const handleDownloadCsv = () => {
    setIsDownloadingCsv(true);
    setTimeout(() => {
      setIsDownloadingCsv(false);
      const csv = generateLedgerCSV(periodTransactions);
      downloadFile(`LedgerLens_TurboTax_QuickBooks_${activeTaxYear}.csv`, csv, 'text/csv');
      showToast('Ledger CSV formatted for TurboTax ready', 'table_chart');
    }, 700);
  };

  const handleDownloadSocialPdf = () => {
    setIsDownloadingSocial(true);
    setTimeout(() => {
      setIsDownloadingSocial(false);
      const htmlReport = generateSocialServicesReportHTML(
        periodTransactions,
        grossIncome,
        totalExpenses,
        netProfit,
        undefined,
        undefined,
        userProfile
      );
      downloadFile(
        `Social_Services_Income_Verification_Report_${activeTaxYear}.html`,
        htmlReport,
        'text/html'
      );
      showToast('Social Services statement exported', 'assignment_ind');
    }, 750);
  };

  return (
    <div className="flex flex-col w-full px-4 space-y-4 pt-2 pb-16">
      {/* Tax Period Selector & Deadline Alert */}
      <div className="flex flex-col space-y-2 pt-1">
        <div className="flex items-center justify-between relative">
          <div className="relative inline-block">
            <button
              type="button"
              onClick={() => setIsPeriodMenuOpen(!isPeriodMenuOpen)}
              className="flex items-center space-x-1.5 bg-[#ffffff] px-4 py-2 rounded-full shadow-sm text-[#0b1c30] hover:bg-[#eff4ff] transition-colors border border-[#e5eeff]"
            >
              <span className="material-symbols-outlined text-[18px] text-[#006c4a]">
                calendar_month
              </span>
              <span className="font-headline-sm text-[14px] font-bold">
                {selectedPeriod}
              </span>
              <span className="material-symbols-outlined text-[18px] text-[#76777d]">
                expand_more
              </span>
            </button>

            {isPeriodMenuOpen && (
              <div className="absolute left-0 top-11 z-30 w-64 bg-[#ffffff] rounded-xl shadow-xl border border-[#e5eeff] p-1.5 max-h-72 overflow-y-auto animate-in fade-in zoom-in-95 duration-150">
                {[
                  'Tax Year 2027 (Q1–Q4)',
                  'Q1 2027 (Jan–Mar)',
                  'Q2 2027 (Apr–Jun)',
                  'Q3 2027 (Jul–Sep)',
                  'Q4 2027 (Oct–Dec)',
                  'Tax Year 2026 (Q1–Q4)',
                  'Q1 2026 (Jan–Mar)',
                  'Q2 2026 (Apr–Jun)',
                  'Q3 2026 (Jul–Sep)',
                  'Q4 2026 (Oct–Dec)',
                  'Custom Tax Window',
                ].map((period) => (
                  <button
                    key={period}
                    type="button"
                    onClick={() => {
                      setSelectedPeriod(period);
                      setIsPeriodMenuOpen(false);
                      showToast(`Tax period set to ${period}`, 'event');
                    }}
                    className={`w-full text-left px-3 py-2 rounded-lg text-xs font-semibold hover:bg-[#eff4ff] transition-colors ${
                      selectedPeriod === period ? 'bg-[#dce9ff] text-[#0b1c30]' : 'text-[#0b1c30]'
                    }`}
                  >
                    {period}
                  </button>
                ))}
              </div>
            )}
          </div>

          <span className="font-label-sm text-[11px] text-[#45464d] bg-[#dce9ff] px-2.5 py-1 rounded-full font-semibold">
            Final Filing
          </span>
        </div>

      {/* Friendly Deadline Banner */}
      {transactions.length > 0 && vaultedCount === transactions.length && (
        <div className="flex items-start gap-3 p-4 rounded-xl bg-[#82f5c1]/30 text-[#0b1c30] shadow-sm border border-[#82f5c1]/50">
          <div className="w-9 h-9 rounded-full bg-[#82f5c1] flex items-center justify-center shrink-0 text-[#00714e]">
            <span
              className="material-symbols-outlined text-[20px]"
              style={{ fontVariationSettings: "'FILL' 1" }}
            >
              verified
            </span>
          </div>
          <div className="flex flex-col min-w-0 flex-1">
            <div className="flex items-center justify-between">
              <span className="font-label-lg text-[13px] font-bold text-[#006c4a]">
                Q4 Estimated Tax Due Jan 15
              </span>
              <span className="font-label-sm text-[10px] text-[#006c4a] font-bold uppercase tracking-wider bg-[#ffffff] px-2 py-0.5 rounded-full shadow-2xs">
                On Track
              </span>
            </div>
            <p className="font-body-sm text-[12px] text-[#45464d] mt-0.5 leading-snug">
              Estimated safe-harbor reserve based on your logged net profit. Confirm your safe-harbor status with a tax professional.
            </p>
          </div>
        </div>
      )}
      </div>

      {/* Tax Snapshot Bento */}
      <div className="grid grid-cols-2 gap-2.5">
        {/* Gross Income Card (Full width top) */}
        <div className="col-span-2 p-4 rounded-xl bg-[#ffffff] shadow-sm flex flex-col justify-between border border-[#e5eeff]/60">
          <div className="flex items-center justify-between">
            <span className="font-label-md text-[12px] text-[#45464d] font-semibold">
              Gross Operating Income
            </span>
            <span className="material-symbols-outlined text-[20px] text-[#006c4a]">
              trending_up
            </span>
          </div>

          <div className="mt-1">
            <span className="font-headline-xl-mobile text-[30px] font-bold tracking-tight text-[#0b1c30] tabular-nums">
              ${grossIncome.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </span>
          </div>

          <div className="flex items-center gap-2 mt-2 pt-1 flex-wrap">
            <div className="flex items-center gap-1.5 bg-[#eff4ff] px-2.5 py-1 rounded-full border border-[#e5eeff]">
              <span className="w-2 h-2 rounded-full bg-[#006c4a]" />
              <span className="font-label-sm text-[11px] text-[#0b1c30] font-medium tabular-nums">
                Cash: ${cashIncome.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="flex items-center gap-1.5 bg-[#eff4ff] px-2.5 py-1 rounded-full border border-[#e5eeff]">
              <span className="w-2 h-2 rounded-full bg-[#565e74]" />
              <span className="font-label-sm text-[11px] text-[#0b1c30] font-medium tabular-nums">
                PayPal: ${paypalIncome.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>
        </div>

        {/* Deductible Expenses */}
        <div className="p-4 rounded-xl bg-[#ffffff] shadow-sm flex flex-col justify-between border border-[#e5eeff]/60">
          <div className="flex items-center justify-between">
            <span className="font-label-sm text-[11px] text-[#45464d] font-semibold">
              Deductible Expenses
            </span>
            <span className="material-symbols-outlined text-[18px] text-[#ba1a1a]">
              receipt
            </span>
          </div>
          <div className="mt-2">
            <span className="font-headline-lg-mobile text-[22px] font-bold text-[#0b1c30] tabular-nums">
              ${totalExpenses.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </span>
            <p className="font-body-sm text-[11px] text-[#006c4a] font-medium mt-0.5">
              {transactions.filter((t) => t.type === 'expense').length} Line items
            </p>
          </div>
        </div>

        {/* Net Taxable Profit */}
        <div className="p-4 rounded-xl bg-[#ffffff] shadow-sm flex flex-col justify-between border border-[#e5eeff]/60">
          <div className="flex items-center justify-between">
            <span className="font-label-sm text-[11px] text-[#45464d] font-semibold">
              Net Taxable Profit
            </span>
            <span className="material-symbols-outlined text-[18px] text-[#006c4a]">
              account_balance
            </span>
          </div>
          <div className="mt-2">
            <span className="font-headline-lg-mobile text-[22px] font-bold text-[#0b1c30] tabular-nums">
              ${netProfit.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </span>
            <p className="font-body-sm text-[11px] text-[#45464d] mt-0.5">
              Sched C Net Line 31
            </p>
          </div>
        </div>

        {/* Recommended Tax Reserve (25%) */}
        <div className="col-span-2 p-4 rounded-xl bg-[#131b2e] text-[#ffffff] shadow-md flex items-center justify-between border border-white/5">
          <div className="flex flex-col">
            <div className="flex items-center gap-1.5">
              <span className="font-label-sm text-[11px] text-[#bec6e0] uppercase tracking-wider font-semibold">
                Recommended Tax Reserve (25%)
              </span>
              <span className="material-symbols-outlined text-[15px] text-[#85f8c4]">info</span>
            </div>
            <span className="font-headline-lg text-[26px] font-bold text-[#ffffff] mt-0.5 tabular-nums">
              ${Math.max(0, netProfit * 0.25).toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </span>
            <span className="font-body-sm text-[11px] text-[#bec6e0]">
              Self-Employment (15.3%) + Fed/State Est.
            </span>
          </div>
          <button
            type="button"
            onClick={() => allocateReserve(reserveNeeded)}
            className="bg-[#006c4a] text-[#ffffff] hover:bg-[#005137] px-3.5 py-2 rounded-lg font-label-md text-[12px] font-semibold active:scale-95 transition-transform flex items-center gap-1 shadow-sm shrink-0"
          >
            <span>Allocate</span>
            <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
          </button>
        </div>
      </div>

      {/* Audit Readiness Card */}
      <div className="p-4 rounded-xl bg-[#ffffff] shadow-sm flex flex-col space-y-2 border border-[#e5eeff]/60">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[#82f5c1]/50 flex items-center justify-center text-[#006c4a]">
              <span
                className="material-symbols-outlined text-[24px]"
                style={{ fontVariationSettings: "'FILL' 1" }}
              >
                shield
              </span>
            </div>
            <div>
              <span className="font-headline-sm text-[15px] font-bold text-[#0b1c30]">
                Audit Readiness
              </span>
              <p className="font-body-sm text-[12px] text-[#45464d]">
                {vaultedCount} of {vaultedCount + unreconciledCount} expenses have verified photo proof
              </p>
            </div>
          </div>
          <div className="text-right">
            <span className="font-headline-md text-[20px] font-bold text-[#006c4a] tabular-nums">
              {auditReadinessPercent}%
            </span>
            <span className="block font-label-sm text-[10px] text-[#45464d] uppercase font-semibold">
              Ready
            </span>
          </div>
        </div>

        {/* Visual Progress Meter */}
        <div className="w-full bg-[#dce9ff] h-2.5 rounded-full overflow-hidden flex">
          <div
            className="bg-[#006c4a] h-full rounded-full transition-all duration-700"
            style={{ width: `${auditReadinessPercent}%` }}
          />
        </div>

        <div className="flex items-center justify-between pt-1">
          <div className="flex items-center gap-1 text-[#45464d]">
            <span className="material-symbols-outlined text-[16px] text-[#006c4a]">
              check_circle
            </span>
            <span className="font-body-sm text-[11px]">Audit trail stored locally on your device</span>
          </div>
          {unreconciledCount > 0 ? (
            <button
              type="button"
              onClick={() => setActiveScreen('ledger')}
              className="font-label-sm text-[11px] text-[#ba1a1a] font-semibold hover:underline"
            >
              {unreconciledCount} Unattached
            </button>
          ) : (
            <span className="font-label-sm text-[11px] text-[#006c4a] font-semibold">
              All Reconciled
            </span>
          )}
        </div>
      </div>

      {/* Expense & Deductions Breakdown */}
      <div className="p-4 rounded-xl bg-[#ffffff] shadow-sm flex flex-col space-y-3 border border-[#e5eeff]/60">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-headline-sm text-[16px] font-bold text-[#0b1c30]">
              Deductions Breakdown
            </h2>
            <p className="font-body-sm text-[12px] text-[#006c4a] flex items-center gap-1 mt-0.5">
              <span className="material-symbols-outlined text-[14px]">done_all</span>
              100% categorized for IRS Schedule C
            </p>
          </div>
          <span className="material-symbols-outlined text-[20px] text-[#76777d]">pie_chart</span>
        </div>

        {/* Segmented Proportional Visual Bar */}
        <div className="w-full h-3 rounded-full flex overflow-hidden shadow-inner gap-0.5">
          {line27aPct > 0 && <div className="h-full bg-[#0b1c30]" style={{ width: `${line27aPct}%` }} title={`Equipment ${line27aPct}%`} />}
          {line9Pct > 0 && <div className="h-full bg-[#006c4a]" style={{ width: `${line9Pct}%` }} title={`Travel & Mileage ${line9Pct}%`} />}
          {line18Pct > 0 && <div className="h-full bg-[#565e74]" style={{ width: `${line18Pct}%` }} title={`Software ${line18Pct}%`} />}
          {line22Pct > 0 && <div className="h-full bg-[#68dba9]" style={{ width: `${line22Pct}%` }} title={`Office Supplies ${line22Pct}%`} />}
          {line24bPct > 0 && <div className="h-full bg-[#d3e4fe]" style={{ width: `${line24bPct}%` }} title={`Meals ${line24bPct}%`} />}
          {otherPct > 0 && <div className="h-full bg-[#e5eeff]" style={{ width: `${otherPct}%` }} title={`Other ${otherPct}%`} />}
        </div>

        {/* Category Line Items list */}
        <div className="space-y-1">
          {line27a > 0 && (
            <div className="flex items-center justify-between p-1.5 rounded-lg hover:bg-[#eff4ff] transition-colors">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-3 h-3 rounded-full bg-[#0b1c30] shrink-0" />
                <span className="font-body-md text-[13px] text-[#0b1c30] truncate">
                  Equipment & Tech (Line 27a)
                </span>
              </div>
              <div className="text-right shrink-0">
                <span className="font-label-lg text-[13px] font-semibold text-[#0b1c30] tabular-nums">
                  ${line27a.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </span>
                <span className="font-body-sm text-[11px] text-[#45464d] ml-1.5">{line27aPct}%</span>
              </div>
            </div>
          )}

          {line9 > 0 && (
            <div className="flex items-center justify-between p-1.5 rounded-lg hover:bg-[#eff4ff] transition-colors">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-3 h-3 rounded-full bg-[#006c4a] shrink-0" />
                <span className="font-body-md text-[13px] text-[#0b1c30] truncate">
                  Travel & Car Mileage (Line 9)
                </span>
              </div>
              <div className="text-right shrink-0">
                <span className="font-label-lg text-[13px] font-semibold text-[#0b1c30] tabular-nums">
                  ${line9.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </span>
                <span className="font-body-sm text-[11px] text-[#45464d] ml-1.5">{line9Pct}%</span>
              </div>
            </div>
          )}

          {line18 > 0 && (
            <div className="flex items-center justify-between p-1.5 rounded-lg hover:bg-[#eff4ff] transition-colors">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-3 h-3 rounded-full bg-[#565e74] shrink-0" />
                <span className="font-body-md text-[13px] text-[#0b1c30] truncate">
                  Software & Subscriptions (Line 18)
                </span>
              </div>
              <div className="text-right shrink-0">
                <span className="font-label-lg text-[13px] font-semibold text-[#0b1c30] tabular-nums">
                  ${line18.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </span>
                <span className="font-body-sm text-[11px] text-[#45464d] ml-1.5">{line18Pct}%</span>
              </div>
            </div>
          )}

          {line22 > 0 && (
            <div className="flex items-center justify-between p-1.5 rounded-lg hover:bg-[#eff4ff] transition-colors">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-3 h-3 rounded-full bg-[#68dba9] shrink-0" />
                <span className="font-body-md text-[13px] text-[#0b1c30] truncate">
                  Office Supplies (Line 22)
                </span>
              </div>
              <div className="text-right shrink-0">
                <span className="font-label-lg text-[13px] font-semibold text-[#0b1c30] tabular-nums">
                  ${line22.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </span>
                <span className="font-body-sm text-[11px] text-[#45464d] ml-1.5">{line22Pct}%</span>
              </div>
            </div>
          )}

          {line24b > 0 && (
            <div className="flex items-center justify-between p-1.5 rounded-lg hover:bg-[#eff4ff] transition-colors">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-3 h-3 rounded-full bg-[#d3e4fe] shrink-0" />
                <span className="font-body-md text-[13px] text-[#0b1c30] truncate">
                  Business Meals 50% (Line 24b)
                </span>
              </div>
              <div className="text-right shrink-0">
                <span className="font-label-lg text-[13px] font-semibold text-[#0b1c30] tabular-nums">
                  ${line24b.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </span>
                <span className="font-body-sm text-[11px] text-[#45464d] ml-1.5">{line24bPct}%</span>
              </div>
            </div>
          )}

          {otherSum > 0 && (
            <div className="flex items-center justify-between p-1.5 rounded-lg hover:bg-[#eff4ff] transition-colors">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-3 h-3 rounded-full bg-[#e5eeff] shrink-0" />
                <span className="font-body-md text-[13px] text-[#0b1c30] truncate">
                  Other Deductible Expenses
                </span>
              </div>
              <div className="text-right shrink-0">
                <span className="font-label-lg text-[13px] font-semibold text-[#0b1c30] tabular-nums">
                  ${otherSum.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </span>
                <span className="font-body-sm text-[11px] text-[#45464d] ml-1.5">{otherPct}%</span>
              </div>
            </div>
          )}

          {totalExpenses === 0 && (
            <div className="text-center py-4 text-[#45464d] text-sm">
              No expenses logged yet.
            </div>
          )}
        </div>
      </div>

      {/* FICA & Medicaid Tax Estimator Card */}
      <div className="p-4 rounded-xl bg-[#ffffff] shadow-sm flex flex-col space-y-3 border border-[#e5eeff]/60">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-headline-sm text-[16px] font-bold text-[#0b1c30]">
              FICA & Medicaid Tax Estimation
            </h3>
            <p className="font-body-sm text-[12px] text-[#45464d] mt-0.5">
              Self-Employment Contributions Act (SECA) & Health Contribution Breakdown
            </p>
          </div>
          <span className="material-symbols-outlined text-[22px] text-[#006c4a]">calculate</span>
        </div>

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <div className="p-3 rounded-lg bg-[#eff4ff]/60 border border-[#e5eeff] flex flex-col">
            <span className="font-label-sm text-[11px] text-[#45464d] font-semibold">Social Security (12.4%)</span>
            <span className="font-headline-sm text-[18px] font-bold text-[#0b1c30] mt-1 tabular-nums">
              ${(Math.max(0, netProfit * 0.9235) * 0.124).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
            <span className="font-body-sm text-[10px] text-[#45464d] mt-0.5">On 92.35% Net SE Income</span>
          </div>

          <div className="p-3 rounded-lg bg-[#eff4ff]/60 border border-[#e5eeff] flex flex-col">
            <span className="font-label-sm text-[11px] text-[#45464d] font-semibold">Medicare Tax (2.9%)</span>
            <span className="font-headline-sm text-[18px] font-bold text-[#0b1c30] mt-1 tabular-nums">
              ${(Math.max(0, netProfit * 0.9235) * 0.029).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
            <span className="font-body-sm text-[10px] text-[#45464d] mt-0.5">Hospital Insurance SECA</span>
          </div>
        </div>

        <div className="p-3 rounded-lg bg-[#f8f9ff] border border-[#e5eeff] flex items-center justify-between">
          <div className="flex flex-col">
            <span className="font-label-sm text-[12px] font-bold text-[#0b1c30]">Total FICA (SECA) Tax Liability</span>
            <span className="font-body-sm text-[11px] text-[#45464d]">Combined Social Security & Medicare</span>
          </div>
          <span className="font-headline-md text-[18px] font-bold text-[#006c4a] tabular-nums">
            ${(Math.max(0, netProfit * 0.9235) * 0.153).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
        </div>

        <div className="p-3 rounded-lg bg-[#e8f8f2]/60 border border-[#82f5c1]/50 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="material-symbols-outlined text-[20px] text-[#006c4a]">medical_services</span>
            <div className="flex flex-col">
              <span className="font-label-sm text-[12px] font-bold text-[#0b1c30]">Medicaid / ACA Premium Estimate (5%)</span>
              <span className="font-body-sm text-[11px] text-[#45464d]">Estimated health coverage contribution</span>
            </div>
          </div>
          <span className="font-headline-md text-[16px] font-bold text-[#006c4a] tabular-nums">
            ${(Math.max(0, netProfit) * 0.05).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
        </div>
      </div>

      {/* One-Tap Export & Reporting Suite */}
      <div className="flex flex-col space-y-2">
        <input
          ref={fileInputRef}
          type="file"
          accept=".zip"
          className="hidden"
          onChange={handleImportZip}
        />

        <div className="flex items-center justify-between px-0.5">
          <h3 className="font-headline-sm text-[16px] font-bold text-[#0b1c30]">
            Export & Import Suite
          </h3>
          <span className="font-label-sm text-[11px] text-[#45464d]">Tax Season Ready</span>
        </div>

        {/* Primary Action: Import Bundle */}
        <div className="p-4 rounded-xl bg-[#eff4ff] shadow-sm flex flex-col space-y-3 border border-[#d3e4fe]">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-lg bg-[#006c4a] text-[#ffffff] flex items-center justify-center">
                <span className="material-symbols-outlined text-[24px]">unarchive</span>
              </div>
              <div>
                <h4 className="font-headline-sm text-[15px] font-bold text-[#0b1c30]">
                  Import Analytics & Ledger (.ZIP)
                </h4>
                <p className="font-body-sm text-[12px] text-[#45464d]">
                  Restore or sync transactions from a LedgerLens ZIP archive
                </p>
              </div>
            </div>
            <span className="font-label-sm text-[10px] bg-[#006c4a] text-[#ffffff] px-2 py-0.5 rounded-full font-bold">
              Restore
            </span>
          </div>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isImporting}
            className="w-full py-3 px-4 rounded-xl bg-[#006c4a] text-[#ffffff] hover:opacity-90 active:scale-[0.99] transition-all flex items-center justify-center gap-2 font-label-lg text-[13px] font-semibold shadow-sm disabled:opacity-60"
          >
            {isImporting ? (
              <>
                <span className="material-symbols-outlined text-[18px] animate-spin">
                  progress_activity
                </span>
                <span>Restoring Archive...</span>
              </>
            ) : (
              <>
                <span className="material-symbols-outlined text-[18px]">file_upload</span>
                <span>Import Tax Bundle ZIP</span>
              </>
            )}
          </button>
        </div>

        {/* Primary Action: Full Bundle */}

        {/* Primary Action: Full Bundle */}
        <div className="p-4 rounded-xl bg-[#ffffff] shadow-sm flex flex-col space-y-3 border border-[#e5eeff]/60">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-lg bg-[#0b1c30] text-[#ffffff] flex items-center justify-center">
                <span className="material-symbols-outlined text-[24px]">folder_zip</span>
              </div>
              <div>
                <h4 className="font-headline-sm text-[15px] font-bold text-[#0b1c30]">
                  Complete Tax Bundle (.ZIP)
                </h4>
                <p className="font-body-sm text-[12px] text-[#45464d]">
                  {vaultedCount} high-res receipt scans + Schedule C Ledger CSV
                </p>
              </div>
            </div>
            <span className="font-label-sm text-[10px] bg-[#82f5c1] text-[#00714e] px-2 py-0.5 rounded-full font-bold">
              CPA Pick
            </span>
          </div>

          <button
            type="button"
            onClick={handleDownloadZip}
            disabled={isDownloadingZip}
            className="w-full py-3 px-4 rounded-xl bg-[#0b1c30] text-[#ffffff] hover:opacity-90 active:scale-[0.99] transition-all flex items-center justify-center gap-2 font-label-lg text-[13px] font-semibold shadow-sm disabled:opacity-60"
          >
            {isDownloadingZip ? (
              <>
                <span className="material-symbols-outlined text-[18px] animate-spin">
                  progress_activity
                </span>
                <span>Generating Archive...</span>
              </>
            ) : (
              <>
                <span className="material-symbols-outlined text-[18px]">download</span>
                <span>Download Complete Archive (.ZIP)</span>
              </>
            )}
          </button>
        </div>

        {/* Secondary Exports Grid */}
        <div className="grid grid-cols-1 gap-2">
          {/* Social Services Proof of Income (PDF) */}
          <div className="p-3.5 rounded-xl bg-[#ffffff] shadow-sm flex items-center justify-between border border-[#e5eeff]/60 hover:border-[#82f5c1]/60 transition-colors">
            <div 
              className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
              onClick={() => setIsSocialServicesOpen(true)}
            >
              <div className="w-10 h-10 rounded-lg bg-[#82f5c1]/30 text-[#006c4a] flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]">assignment_ind</span>
              </div>
              <div className="min-w-0 pr-2">
                <div className="flex items-center gap-1.5">
                  <span className="font-headline-sm text-[14px] font-bold text-[#0b1c30] truncate">
                    Social Services Income Report
                  </span>
                  <span className="bg-[#82f5c1] text-[#00714e] text-[9px] font-bold px-1.5 py-0.2 rounded-full uppercase">
                    Benefits PDF
                  </span>
                </div>
                <span className="font-body-sm text-[12px] text-[#45464d] block truncate">
                  Official verification for SNAP, Medicaid & Housing
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setIsSocialServicesOpen(true)}
                title="Preview and customize verification statement"
                className="p-2.5 rounded-lg bg-[#eff4ff] hover:bg-[#e5eeff] text-[#0b1c30] active:scale-95 transition-all"
              >
                <span className="material-symbols-outlined text-[18px]">visibility</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadSocialPdf}
                disabled={isDownloadingSocial}
                title="Download Social Services Income Statement PDF"
                className="p-2.5 rounded-lg bg-[#131b2e] text-[#ffffff] hover:bg-[#213145] active:scale-95 transition-all disabled:opacity-60"
              >
                {isDownloadingSocial ? (
                  <span className="material-symbols-outlined text-[18px] animate-spin">
                    progress_activity
                  </span>
                ) : (
                  <span className="material-symbols-outlined text-[18px]">file_download</span>
                )}
              </button>
            </div>
          </div>

          {/* PDF Schedule C */}
          <div className="p-3.5 rounded-xl bg-[#ffffff] shadow-sm flex items-center justify-between border border-[#e5eeff]/60">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-lg bg-[#ffdad6] text-[#ba1a1a] flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]">picture_as_pdf</span>
              </div>
              <div className="min-w-0">
                <span className="font-headline-sm text-[14px] font-bold text-[#0b1c30] block truncate">
                  IRS Schedule C Summary
                </span>
                <span className="font-body-sm text-[12px] text-[#45464d] block">
                  PDF with official line allocations
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isDownloadingPdf}
              className="shrink-0 p-2.5 rounded-lg bg-[#e5eeff] hover:bg-[#dce9ff] text-[#0b1c30] active:scale-95 transition-all"
            >
              {isDownloadingPdf ? (
                <span className="material-symbols-outlined text-[20px] animate-spin">
                  progress_activity
                </span>
              ) : (
                <span className="material-symbols-outlined text-[20px]">file_download</span>
              )}
            </button>
          </div>

          {/* CSV / Spreadsheet */}
          <div className="p-3.5 rounded-xl bg-[#ffffff] shadow-sm flex items-center justify-between border border-[#e5eeff]/60">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-lg bg-[#82f5c1]/50 text-[#006c4a] flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]">table_view</span>
              </div>
              <div className="min-w-0">
                <span className="font-headline-sm text-[14px] font-bold text-[#0b1c30] block truncate">
                  Export CSV / Excel
                </span>
                <span className="font-body-sm text-[12px] text-[#45464d] block">
                  TurboTax & QuickBooks mapping
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={handleDownloadCsv}
              disabled={isDownloadingCsv}
              className="shrink-0 p-2.5 rounded-lg bg-[#e5eeff] hover:bg-[#dce9ff] text-[#0b1c30] active:scale-95 transition-all"
            >
              {isDownloadingCsv ? (
                <span className="material-symbols-outlined text-[20px] animate-spin">
                  progress_activity
                </span>
              ) : (
                <span className="material-symbols-outlined text-[20px]">file_download</span>
              )}
            </button>
          </div>

          {/* Submit to Social Services Caseworker Button */}
          <button
            type="button"
            onClick={() => setIsSocialServicesOpen(true)}
            className="w-full p-3.5 rounded-xl bg-[#eff4ff] hover:bg-[#e5eeff] flex items-center justify-between text-[#0b1c30] active:scale-[0.99] transition-all border border-[#e5eeff]"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#82f5c1]/30 text-[#006c4a] flex items-center justify-center">
                <span className="material-symbols-outlined text-[22px]">assignment_turned_in</span>
              </div>
              <div className="text-left">
                <span className="font-headline-sm text-[14px] font-bold block">
                  Submit to Social Services Caseworker
                </span>
                <span className="font-body-sm text-[12px] text-[#45464d] block">
                  Income statement prepared for your caseworker, with Case ID
                </span>
              </div>
            </div>
            <span className="material-symbols-outlined text-[20px] text-[#76777d]">chevron_right</span>
          </button>

          {/* Share with Accountant Button */}
          <button
            type="button"
            onClick={() => setIsShareCpaOpen(true)}
            className="w-full p-3.5 rounded-xl bg-[#eff4ff] hover:bg-[#e5eeff] flex items-center justify-between text-[#0b1c30] active:scale-[0.99] transition-all border border-[#e5eeff]"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#d3e4fe] text-[#0b1c30] flex items-center justify-center">
                <span className="material-symbols-outlined text-[22px]">forward_to_inbox</span>
              </div>
              <div className="text-left">
                <span className="font-headline-sm text-[14px] font-bold block">
                  Send directly to CPA
                </span>
                <span className="font-body-sm text-[12px] text-[#45464d] block">
                  Exportable tax bundle to attach in your email app
                </span>
              </div>
            </div>
            <span className="material-symbols-outlined text-[20px] text-[#76777d]">chevron_right</span>
          </button>
        </div>
      </div>
    </div>
  );
};
