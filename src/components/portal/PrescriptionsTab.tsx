import React, { useEffect, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import type { PrescriptionRecord } from '../../types/hospital';

export const PrescriptionsTab: React.FC = () => {
  const [prescriptions, setPrescriptions] = useState<PrescriptionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  useEffect(() => {
    setLoading(true);
    authFetch('/api/prescriptions')
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to load prescriptions');
        setPrescriptions(data.prescriptions ?? []);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load prescriptions'))
      .finally(() => setLoading(false));
  }, []);

  const downloadPdf = async (rx: PrescriptionRecord) => {
    setDownloadingId(rx.id);
    setError(null);
    try {
      const res = await authFetch(`/api/prescriptions/${rx.id}/pdf`);
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'PDF download unauthorized or unavailable.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${rx.prescriptionCode}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PDF download failed.');
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-display text-2xl font-bold text-slate-900">Prescriptions</h2>
        <p className="text-sm text-slate-600 mt-1">
          Prescription PDFs are streamed only after verifying your signed-in role and record ownership.
        </p>
      </div>

      {error && <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>}

      {loading ? (
        <div className="h-32 rounded-xl border border-slate-200 bg-slate-50 animate-pulse" />
      ) : prescriptions.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
          No prescriptions available for your account.
        </div>
      ) : (
        <div className="space-y-4">
          {prescriptions.map((rx) => (
            <div key={rx.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="font-mono text-xs text-slate-500">
                    {rx.prescriptionCode} · Issued {rx.issuedDate}
                  </div>
                  <h3 className="font-display text-base font-bold text-slate-900 mt-0.5">
                    {rx.patientName} ({rx.patientCode})
                  </h3>
                  <p className="text-xs text-slate-600">
                    {rx.doctorName} · {rx.doctorQualifications}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer no-print"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Print
                  </button>
                  <button
                    type="button"
                    disabled={downloadingId === rx.id}
                    onClick={() => downloadPdf(rx)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 cursor-pointer no-print"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {downloadingId === rx.id ? 'Generating...' : 'Download PDF'}
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto border-t border-slate-200 pt-3">
                <table className="w-full text-left text-xs">
                  <thead className="text-slate-500">
                    <tr>
                      <th className="py-1.5 pr-3">Medicine</th>
                      <th className="py-1.5 pr-3">Dosage</th>
                      <th className="py-1.5 pr-3">Frequency</th>
                      <th className="py-1.5 pr-3">Duration</th>
                      <th className="py-1.5 pr-3 text-right">Qty</th>
                      <th className="py-1.5">Instructions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-800">
                    {rx.items.map((item) => (
                      <tr key={item.id}>
                        <td className="py-2 pr-3 font-medium">{item.medicineName}</td>
                        <td className="py-2 pr-3 font-mono">{item.dosage}</td>
                        <td className="py-2 pr-3">{item.frequency}</td>
                        <td className="py-2 pr-3">{item.duration}</td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums">{item.quantity}</td>
                        <td className="py-2 text-slate-600">{item.instructions || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {rx.generalInstructions && (
                <p className="text-xs text-slate-600 border-t border-slate-100 pt-2">
                  Instructions: {rx.generalInstructions}
                  {rx.followUpDate ? ` · Follow-up: ${rx.followUpDate}` : ''}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
