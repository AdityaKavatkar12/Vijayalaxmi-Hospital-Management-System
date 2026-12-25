import React, { useCallback, useEffect, useState } from 'react';
import { Plus, X, Download, Printer } from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import {
  formatCurrency,
  formatLabel,
  type AuthUserContext,
  type InvoiceRecord,
  type PatientRecord,
} from '../../types/hospital';

interface BillingTabProps {
  authUser: AuthUserContext;
  currency: string;
}

export const BillingTab: React.FC<BillingTabProps> = ({ authUser, currency }) => {
  const canManage =
    authUser.role === 'admin' || (authUser.role === 'staff' && authUser.staffCanManageBilling);
  const isAdmin = authUser.role === 'admin';

  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [invPatientId, setInvPatientId] = useState('');
  const [invDesc, setInvDesc] = useState('General Outpatient Consultation');
  const [invQty, setInvQty] = useState('1');
  const [invAmount, setInvAmount] = useState('500');
  const [invNotes, setInvNotes] = useState('');

  const [payFor, setPayFor] = useState<InvoiceRecord | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<'cash' | 'bank_transfer' | 'cheque' | 'upi_offline'>('cash');
  const [payRef, setPayRef] = useState('');

  const [concFor, setConcFor] = useState<InvoiceRecord | null>(null);
  const [concType, setConcType] = useState<'fixed' | 'percentage'>('fixed');
  const [concVal, setConcVal] = useState('100');
  const [concReason, setConcReason] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/invoices');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load invoices');
      setInvoices(data.invoices ?? []);

      if (canManage) {
        const pRes = await authFetch('/api/patients');
        const pData = await pRes.json();
        if (pRes.ok) {
          setPatients(pData.patients ?? []);
          if (!invPatientId && pData.patients?.[0]) {
            setInvPatientId(String(pData.patients[0].id));
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load billing records.');
    } finally {
      setLoading(false);
    }
  }, [canManage, invPatientId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      const res = await authFetch('/api/invoices', {
        method: 'POST',
        body: JSON.stringify({
          patientId: Number(invPatientId),
          notes: invNotes,
          items: [{ description: invDesc, quantity: Number(invQty), unitAmount: Number(invAmount) }],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Invoice creation failed');
      setMessage(`Invoice ${data.invoice.invoiceNumber} created.`);
      setShowCreate(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create invoice.');
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payFor) return;
    setError(null);
    setMessage(null);
    try {
      const res = await authFetch(`/api/invoices/${payFor.id}/payments`, {
        method: 'POST',
        body: JSON.stringify({
          amount: Number(payAmount),
          method: payMethod,
          referenceNumber: payRef,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Payment recording failed');
      setMessage(`Manual receipt ${data.payment.receiptNumber} recorded.`);
      setPayFor(null);
      setPayRef('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment failed.');
    }
  };

  const handleConcession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!concFor) return;
    setError(null);
    setMessage(null);
    try {
      const res = await authFetch(`/api/invoices/${concFor.id}/concessions`, {
        method: 'POST',
        body: JSON.stringify({
          type: concType,
          value: Number(concVal),
          reason: concReason,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Concession request failed');
      setMessage(isAdmin ? 'Concession applied and invoice recalculated.' : 'Concession submitted for admin approval.');
      setConcFor(null);
      setConcReason('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Concession failed.');
    }
  };

  const decideConcession = async (id: number, decision: 'approved' | 'rejected') => {
    setError(null);
    try {
      const res = await authFetch(`/api/concessions/${id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Decision failed');
      setMessage(`Concession ${decision}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update concession.');
    }
  };

  const reversePayment = async (paymentId: number) => {
    setError(null);
    try {
      const res = await authFetch(`/api/payments/${paymentId}/reverse`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Reversal failed');
      setMessage('Payment reversed cleanly with audit trail preserved.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reversal failed.');
    }
  };

  const downloadBillingPdf = async (inv: InvoiceRecord, mode: 'invoice' | 'receipt') => {
    setError(null);
    try {
      const endpoint = mode === 'receipt' ? `/api/invoices/${inv.id}/receipt` : `/api/invoices/${inv.id}/pdf`;
      const res = await authFetch(endpoint);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Unable to download ${mode} PDF.`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${mode === 'receipt' ? 'RECEIPT-' : ''}${inv.invoiceNumber}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF download failed.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900">Billing & Manual Payments</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Offline hospital billing only (cash, bank transfer, cheque, offline UPI) with traceable payment history.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            Create Invoice
          </button>
        )}
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}
      {message && <div className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900">{message}</div>}

      {loading ? (
        <div className="h-40 rounded-xl border border-slate-200 bg-slate-50 animate-pulse" />
      ) : invoices.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          No invoices found.
        </div>
      ) : (
        <div className="space-y-4">
          {invoices.map((inv) => {
            const balance = Math.max(0, Number(inv.totalAmount) - Number(inv.paidAmount));
            return (
              <div key={inv.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="font-mono text-xs text-slate-500">
                      {inv.invoiceNumber} · Issued {inv.issuedDate}
                    </div>
                    <h3 className="font-display text-base font-bold text-slate-900 mt-0.5">
                      {inv.patientName} ({inv.patientCode})
                    </h3>
                    <div className="text-xs text-slate-600 mt-1">
                      Status: <span className="font-semibold text-slate-900">{formatLabel(inv.status)}</span>
                      {Number(inv.concessionAmount) > 0 && ` · Concession ${formatCurrency(inv.concessionAmount, currency)}`}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="text-lg font-bold text-slate-900">{formatCurrency(inv.totalAmount, currency)}</div>
                    <div className="text-xs text-emerald-700">Paid: {formatCurrency(inv.paidAmount, currency)}</div>
                    <div className="text-xs text-amber-700">Balance: {formatCurrency(balance, currency)}</div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3 no-print">
                  <button
                    type="button"
                    onClick={() => void downloadBillingPdf(inv, 'invoice')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Invoice PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => void downloadBillingPdf(inv, 'receipt')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Receipt PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Print
                  </button>
                  {canManage && inv.status !== 'cancelled' && inv.status !== 'refunded' && balance > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setPayFor(inv);
                        setPayAmount(balance.toFixed(2));
                      }}
                      className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 cursor-pointer"
                    >
                      Record Payment
                    </button>
                  )}
                  {canManage && inv.status !== 'cancelled' && inv.status !== 'refunded' && (
                    <button
                      type="button"
                      onClick={() => setConcFor(inv)}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      {isAdmin ? 'Apply Concession' : 'Request Concession'}
                    </button>
                  )}
                </div>

                {inv.concessions.length > 0 && (
                  <div className="border-t border-slate-100 pt-3 space-y-2">
                    <div className="text-xs font-semibold text-slate-700">Concessions</div>
                    {inv.concessions.map((c) => (
                      <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                        <span>
                          {c.type === 'percentage' ? `${c.value}%` : formatCurrency(c.value, currency)} ({formatCurrency(c.computedAmount, currency)}) — {c.reason} ·{' '}
                          <span className="font-semibold text-slate-900">{formatLabel(c.status)}</span>
                        </span>
                        {isAdmin && c.status === 'pending' && (
                          <div className="space-x-2">
                            <button type="button" onClick={() => decideConcession(c.id, 'approved')} className="font-semibold text-teal-700 hover:underline cursor-pointer">
                              Approve
                            </button>
                            <button type="button" onClick={() => decideConcession(c.id, 'rejected')} className="font-semibold text-red-700 hover:underline cursor-pointer">
                              Reject
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {inv.payments.length > 0 && (
                  <div className="border-t border-slate-100 pt-3 space-y-1.5">
                    <div className="text-xs font-semibold text-slate-700">Payment Receipts</div>
                    {inv.payments.map((p) => (
                      <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                        <span className={p.status === 'reversed' ? 'text-slate-400 line-through' : 'text-slate-700'}>
                          {p.receiptNumber} · {p.paymentDate} · {formatLabel(p.method)} · {formatCurrency(p.amount, currency)}
                          {p.referenceNumber ? ` · Ref ${p.referenceNumber}` : ''} ({p.status})
                        </span>
                        {isAdmin && p.status === 'recorded' && (
                          <button type="button" onClick={() => reversePayment(p.id)} className="font-sans text-red-700 hover:underline cursor-pointer">
                            Reverse
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {showCreate && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form onSubmit={handleCreateInvoice} className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 space-y-3 text-sm">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="font-display text-base font-bold text-slate-900">Create Invoice</h3>
              <button type="button" onClick={() => setShowCreate(false)} aria-label="Close" className="p-1 text-slate-500 cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Patient</span>
              <select value={invPatientId} onChange={(e) => setInvPatientId(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
                {patients.map((p) => <option key={p.id} value={p.id}>{p.patientCode} — {p.name}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Item Description</span>
              <input required value={invDesc} onChange={(e) => setInvDesc(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Quantity</span>
                <input type="number" min={1} required value={invQty} onChange={(e) => setInvQty(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono" />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Unit Amount</span>
                <input type="number" min={0} step="0.01" required value={invAmount} onChange={(e) => setInvAmount(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono" />
              </label>
            </div>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Notes</span>
              <input value={invNotes} onChange={(e) => setInvNotes(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
            </label>
            <button type="submit" className="w-full rounded-lg bg-slate-900 py-2 text-xs font-semibold text-white cursor-pointer">
              Generate Invoice
            </button>
          </form>
        </div>
      )}

      {payFor && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form onSubmit={handleRecordPayment} className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 space-y-3 text-sm">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="font-display text-base font-bold text-slate-900">Record Payment ({payFor.invoiceNumber})</h3>
              <button type="button" onClick={() => setPayFor(null)} aria-label="Close" className="p-1 text-slate-500 cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Amount</span>
              <input type="number" min={0.01} step="0.01" required value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono" />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Offline Method</span>
              <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as 'cash' | 'bank_transfer' | 'cheque' | 'upi_offline')} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
                <option value="cash">Cash</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="cheque">Cheque</option>
                <option value="upi_offline">Offline UPI / Counter Desk</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Reference Number</span>
              <input value={payRef} onChange={(e) => setPayRef(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono" />
            </label>
            <button type="submit" className="w-full rounded-lg bg-teal-700 py-2 text-xs font-semibold text-white cursor-pointer">
              Save Manual Receipt
            </button>
          </form>
        </div>
      )}

      {concFor && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form onSubmit={handleConcession} className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 space-y-3 text-sm">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="font-display text-base font-bold text-slate-900">Concession ({concFor.invoiceNumber})</h3>
              <button type="button" onClick={() => setConcFor(null)} aria-label="Close" className="p-1 text-slate-500 cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Type</span>
                <select value={concType} onChange={(e) => setConcType(e.target.value as 'fixed' | 'percentage')} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
                  <option value="fixed">Fixed Amount</option>
                  <option value="percentage">Percentage (%)</option>
                </select>
              </label>
              <label className="block">
                <span className="text-xs font-medium text-slate-700">Value</span>
                <input type="number" min={1} step="0.01" required value={concVal} onChange={(e) => setConcVal(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-mono" />
              </label>
            </div>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Reason *</span>
              <textarea required rows={2} value={concReason} onChange={(e) => setConcReason(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
            </label>
            <button type="submit" className="w-full rounded-lg bg-slate-900 py-2 text-xs font-semibold text-white cursor-pointer">
              {isAdmin ? 'Apply Concession' : 'Submit Request'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
