import PDFDocument from 'pdfkit';
import type { Response } from 'express';

export interface PrescriptionPdfPayload {
  hospitalName: string;
  hospitalAddress: string;
  hospitalPhone: string;
  hospitalEmail: string;
  prescriptionCode: string;
  issuedDate: string;
  doctorName: string;
  doctorQualifications: string;
  doctorRegNumber: string;
  doctorCouncil: string;
  patientCode: string;
  patientName: string;
  patientAge: number;
  patientGender: string;
  diagnosis: string;
  generalInstructions: string;
  followUpDate: string | null;
  items: Array<{
    medicineName: string;
    dosage: string;
    frequency: string;
    duration: string;
    quantity: number;
    instructions: string;
  }>;
}

export function streamPrescriptionPdf(res: Response, data: PrescriptionPdfPayload): void {
  const doc = new PDFDocument({ margin: 48, size: 'A4' });

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${data.prescriptionCode.replace(/[^A-Za-z0-9_-]/g, '')}.pdf"`,
  );
  res.setHeader('Cache-Control', 'no-store, private');

  doc.pipe(res);

  // Header band
  doc.rect(0, 0, doc.page.width, 96).fill('#0f172a');
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(20).text(data.hospitalName, 48, 28);
  doc.fillColor('#cbd5e1').font('Helvetica').fontSize(9.5).text(data.hospitalAddress, 48, 54);
  doc.text(`Phone: ${data.hospitalPhone}  |  Email: ${data.hospitalEmail}`, 48, 68);

  // Prescription metadata
  doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(13).text('PRESCRIPTION', 48, 120);
  doc.font('Helvetica').fontSize(10).fillColor('#334155');
  doc.text(`Prescription No: ${data.prescriptionCode}`, 360, 120, { align: 'right', width: 185 });
  doc.text(`Issued Date: ${data.issuedDate}`, 360, 134, { align: 'right', width: 185 });

  doc.moveTo(48, 154).lineTo(547, 154).strokeColor('#cbd5e1').lineWidth(1).stroke();

  // Patient & Doctor info
  doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(10).text('Patient Details', 48, 168);
  doc.font('Helvetica').fontSize(10).fillColor('#334155');
  doc.text(`Name: ${data.patientName} (${data.patientCode})`, 48, 184);
  doc.text(`Age / Gender: ${data.patientAge} yrs / ${data.patientGender}`, 48, 198);
  if (data.diagnosis) {
    doc.text(`Diagnosis: ${data.diagnosis}`, 48, 212, { width: 250 });
  }

  doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(10).text('Prescribing Physician', 320, 168);
  doc.font('Helvetica').fontSize(10).fillColor('#334155');
  doc.text(data.doctorName, 320, 184);
  doc.text(data.doctorQualifications, 320, 198, { width: 227 });
  doc.text(`Reg No: ${data.doctorRegNumber}`, 320, 212);
  doc.text(data.doctorCouncil, 320, 226, { width: 227 });

  // Medicines table
  let y = 264;
  doc.rect(48, y, 499, 24).fill('#f1f5f9');
  doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9.5);
  doc.text('Medicine', 56, y + 7, { width: 150 });
  doc.text('Dosage', 210, y + 7, { width: 70 });
  doc.text('Frequency', 284, y + 7, { width: 85 });
  doc.text('Duration', 374, y + 7, { width: 65 });
  doc.text('Qty', 442, y + 7, { width: 35 });
  doc.text('Instructions', 478, y + 7, { width: 64 });
  y += 30;

  doc.font('Helvetica').fontSize(9.5).fillColor('#1e293b');
  for (const item of data.items) {
    const rowHeight = 28;
    doc.text(item.medicineName, 56, y, { width: 150 });
    doc.text(item.dosage, 210, y, { width: 70 });
    doc.text(item.frequency, 284, y, { width: 85 });
    doc.text(item.duration, 374, y, { width: 65 });
    doc.text(String(item.quantity), 442, y, { width: 35 });
    doc.text(item.instructions || '-', 478, y, { width: 64 });
    y += rowHeight;
    doc.moveTo(48, y - 6).lineTo(547, y - 6).strokeColor('#e2e8f0').lineWidth(0.5).stroke();
  }

  y += 16;
  if (data.generalInstructions) {
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(10).text('Instructions', 48, y);
    y += 16;
    doc.font('Helvetica').fontSize(10).fillColor('#334155').text(data.generalInstructions, 48, y, {
      width: 499,
    });
    y += 40;
  }

  if (data.followUpDate) {
    doc.fillColor('#0f766e').font('Helvetica-Bold').fontSize(10).text(
      `Recommended Follow-up Date: ${data.followUpDate}`,
      48,
      y,
    );
  }

  // Footer
  doc.fillColor('#64748b').font('Helvetica').fontSize(8.5).text(
    'This document was issued securely via the Vijayalaxmi Hospital Management System. Verify authenticity with the hospital desk if required.',
    48,
    doc.page.height - 54,
    { width: 499, align: 'center' },
  );

  doc.end();
}

export interface InvoicePdfPayload {
  hospitalName: string;
  hospitalAddress: string;
  hospitalPhone: string;
  hospitalEmail: string;
  currency: string;
  invoiceNumber: string;
  issuedDate: string;
  status: string;
  patientCode: string;
  patientName: string;
  patientPhone: string;
  patientCity: string;
  subtotal: number;
  discountAmount: number;
  concessionAmount: number;
  taxPercent: number;
  taxAmount: number;
  totalAmount: number;
  paidAmount: number;
  balanceDue: number;
  notes: string;
  items: Array<{
    description: string;
    quantity: number;
    unitAmount: number;
    lineTotal: number;
  }>;
  payments: Array<{
    receiptNumber: string;
    paymentDate: string;
    method: string;
    referenceNumber: string;
    amount: number;
    status: string;
  }>;
  mode: 'invoice' | 'receipt';
}

function money(val: number, currency: string): string {
  return `${currency} ${val.toFixed(2)}`;
}

export function streamInvoiceOrReceiptPdf(res: Response, data: InvoicePdfPayload): void {
  const doc = new PDFDocument({ margin: 48, size: 'A4' });
  const prefix = data.mode === 'receipt' ? 'RECEIPT-' : '';
  const safeName = `${prefix}${data.invoiceNumber}`.replace(/[^A-Za-z0-9_-]/g, '');

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${safeName}.pdf"`);
  res.setHeader('Cache-Control', 'no-store, private');

  doc.pipe(res);

  // Header band
  doc.rect(0, 0, doc.page.width, 96).fill('#0f172a');
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(20).text(data.hospitalName, 48, 28);
  doc.fillColor('#cbd5e1').font('Helvetica').fontSize(9.5).text(data.hospitalAddress, 48, 54);
  doc.text(`Phone: ${data.hospitalPhone}  |  Email: ${data.hospitalEmail}`, 48, 68);

  const heading = data.mode === 'receipt' ? 'PAYMENT RECEIPT' : 'HOSPITAL INVOICE';
  doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(13).text(heading, 48, 120);
  doc.font('Helvetica').fontSize(10).fillColor('#334155');
  doc.text(`Invoice No: ${data.invoiceNumber}`, 340, 120, { align: 'right', width: 205 });
  doc.text(`Date: ${data.issuedDate}  |  Status: ${data.status.replaceAll('_', ' ').toUpperCase()}`, 300, 134, {
    align: 'right',
    width: 245,
  });

  doc.moveTo(48, 154).lineTo(547, 154).strokeColor('#cbd5e1').lineWidth(1).stroke();

  doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(10).text('Billed To', 48, 168);
  doc.font('Helvetica').fontSize(10).fillColor('#334155');
  doc.text(`${data.patientName} (${data.patientCode})`, 48, 184);
  doc.text(`${data.patientCity}${data.patientPhone ? ` · Phone: ${data.patientPhone}` : ''}`, 48, 198);

  let y = 230;
  if (data.mode === 'invoice') {
    doc.rect(48, y, 499, 24).fill('#f1f5f9');
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(9.5);
    doc.text('Description', 56, y + 7, { width: 260 });
    doc.text('Qty', 320, y + 7, { width: 45, align: 'right' });
    doc.text('Unit Price', 375, y + 7, { width: 80, align: 'right' });
    doc.text('Line Total', 460, y + 7, { width: 80, align: 'right' });
    y += 30;

    doc.font('Helvetica').fontSize(9.5).fillColor('#1e293b');
    for (const item of data.items) {
      doc.text(item.description, 56, y, { width: 260 });
      doc.text(String(item.quantity), 320, y, { width: 45, align: 'right' });
      doc.text(money(item.unitAmount, data.currency), 375, y, { width: 80, align: 'right' });
      doc.text(money(item.lineTotal, data.currency), 460, y, { width: 80, align: 'right' });
      y += 24;
      doc.moveTo(48, y - 5).lineTo(547, y - 5).strokeColor('#e2e8f0').lineWidth(0.5).stroke();
    }

    y += 10;
    const summaryX = 330;
    const valX = 450;
    doc.font('Helvetica').fontSize(9.5).fillColor('#334155');
    doc.text('Subtotal', summaryX, y, { width: 110, align: 'right' });
    doc.text(money(data.subtotal, data.currency), valX, y, { width: 90, align: 'right' });
    y += 16;

    if (data.discountAmount > 0) {
      doc.text('Discount', summaryX, y, { width: 110, align: 'right' });
      doc.text(`- ${money(data.discountAmount, data.currency)}`, valX, y, { width: 90, align: 'right' });
      y += 16;
    }
    if (data.concessionAmount > 0) {
      doc.text('Concession', summaryX, y, { width: 110, align: 'right' });
      doc.text(`- ${money(data.concessionAmount, data.currency)}`, valX, y, { width: 90, align: 'right' });
      y += 16;
    }
    if (data.taxAmount > 0) {
      doc.text(`Tax (${data.taxPercent}%)`, summaryX, y, { width: 110, align: 'right' });
      doc.text(money(data.taxAmount, data.currency), valX, y, { width: 90, align: 'right' });
      y += 16;
    }

    doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#0f172a');
    doc.text('Total Payable', summaryX, y + 4, { width: 110, align: 'right' });
    doc.text(money(data.totalAmount, data.currency), valX, y + 4, { width: 90, align: 'right' });
    y += 22;
    doc.font('Helvetica').fontSize(9.5).fillColor('#0f766e');
    doc.text('Paid Amount', summaryX, y, { width: 110, align: 'right' });
    doc.text(money(data.paidAmount, data.currency), valX, y, { width: 90, align: 'right' });
    y += 16;
    doc.fillColor('#b45309');
    doc.text('Balance Due', summaryX, y, { width: 110, align: 'right' });
    doc.text(money(data.balanceDue, data.currency), valX, y, { width: 90, align: 'right' });
    y += 30;
  }

  // Recorded Payments Table (always included in receipt mode, shown on invoice when present)
  if (data.mode === 'receipt' || data.payments.length > 0) {
    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(10).text('Payment History', 48, y);
    y += 18;
    doc.rect(48, y, 499, 22).fill('#f1f5f9');
    doc.font('Helvetica-Bold').fontSize(9).fillColor('#0f172a');
    doc.text('Receipt No', 56, y + 6, { width: 105 });
    doc.text('Date', 165, y + 6, { width: 70 });
    doc.text('Method', 240, y + 6, { width: 95 });
    doc.text('Reference', 340, y + 6, { width: 85 });
    doc.text('Status', 428, y + 6, { width: 52 });
    doc.text('Amount', 482, y + 6, { width: 60, align: 'right' });
    y += 26;

    doc.font('Helvetica').fontSize(9).fillColor('#1e293b');
    if (data.payments.length === 0) {
      doc.text('No offline payments recorded yet.', 56, y);
      y += 20;
    } else {
      for (const p of data.payments) {
        doc.text(p.receiptNumber, 56, y, { width: 105 });
        doc.text(p.paymentDate, 165, y, { width: 70 });
        doc.text(p.method.replaceAll('_', ' '), 240, y, { width: 95 });
        doc.text(p.referenceNumber || '—', 340, y, { width: 85 });
        doc.text(p.status, 428, y, { width: 52 });
        doc.text(money(p.amount, data.currency), 482, y, { width: 60, align: 'right' });
        y += 20;
        doc.moveTo(48, y - 4).lineTo(547, y - 4).strokeColor('#e2e8f0').lineWidth(0.5).stroke();
      }
    }

    if (data.mode === 'receipt') {
      y += 14;
      doc.font('Helvetica-Bold').fontSize(10).fillColor('#0f172a');
      doc.text(`Invoice Total: ${money(data.totalAmount, data.currency)}  |  Total Paid: ${money(data.paidAmount, data.currency)}  |  Remaining Balance: ${money(data.balanceDue, data.currency)}`, 48, y);
    }
  }

  if (data.notes) {
    y += 28;
    doc.font('Helvetica').fontSize(9).fillColor('#475569').text(`Notes: ${data.notes}`, 48, y, { width: 499 });
  }

  doc.fillColor('#64748b').font('Helvetica').fontSize(8.5).text(
    'Official offline billing record issued by Vijayalaxmi Hospital Management System.',
    48,
    doc.page.height - 54,
    { width: 499, align: 'center' },
  );

  doc.end();
}

export interface PatientSummaryPdfPayload {
  hospitalName: string;
  hospitalAddress: string;
  hospitalPhone: string;
  hospitalEmail: string;
  generatedDate: string;
  patientCode: string;
  name: string;
  age: number;
  gender: string;
  city: string;
  phone: string;
  heightM: number;
  weightKg: number;
  bmi: number;
  bmiVerdict: string;
  allergies: string;
  conditions: string;
  consultations: Array<{
    consultationDate: string;
    doctorName: string;
    diagnosis: string;
    treatmentPlan: string;
    followUpDate: string | null;
  }>;
  prescriptions: Array<{
    prescriptionCode: string;
    issuedDate: string;
    doctorName: string;
    medicines: string;
  }>;
}

export function streamPatientSummaryPdf(res: Response, data: PatientSummaryPdfPayload): void {
  const doc = new PDFDocument({ margin: 48, size: 'A4' });
  const safeCode = data.patientCode.replace(/[^A-Za-z0-9_-]/g, '');

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${safeCode}-medical-summary.pdf"`);
  res.setHeader('Cache-Control', 'no-store, private');

  doc.pipe(res);

  doc.rect(0, 0, doc.page.width, 92).fill('#0f172a');
  doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(20).text(data.hospitalName, 48, 26);
  doc.fillColor('#cbd5e1').font('Helvetica').fontSize(9.5).text(data.hospitalAddress, 48, 52);
  doc.text(`Phone: ${data.hospitalPhone}  |  Email: ${data.hospitalEmail}`, 48, 66);

  doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(13).text('PATIENT MEDICAL RECORD SUMMARY', 48, 114);
  doc.font('Helvetica').fontSize(9.5).fillColor('#475569').text(`Generated: ${data.generatedDate}`, 360, 116, {
    align: 'right',
    width: 185,
  });
  doc.moveTo(48, 136).lineTo(547, 136).strokeColor('#cbd5e1').lineWidth(1).stroke();

  doc.font('Helvetica-Bold').fontSize(10).fillColor('#0f172a').text('Patient Profile & Vitals', 48, 150);
  doc.font('Helvetica').fontSize(9.5).fillColor('#334155');
  doc.text(`Patient ID: ${data.patientCode}    Name: ${data.name}`, 48, 166);
  doc.text(`Age / Gender: ${data.age} yrs / ${data.gender}    City: ${data.city}    Phone: ${data.phone || '—'}`, 48, 180);
  doc.text(`Height: ${data.heightM.toFixed(2)} m    Weight: ${data.weightKg.toFixed(1)} kg    BMI: ${data.bmi.toFixed(2)} (${data.bmiVerdict})`, 48, 194);
  doc.text(`Allergies: ${data.allergies || 'None reported'}`, 48, 208, { width: 499 });
  doc.text(`Existing Conditions: ${data.conditions || 'None reported'}`, 48, 222, { width: 499 });

  let y = 252;
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#0f172a').text('Consultation History', 48, y);
  y += 16;
  doc.font('Helvetica').fontSize(9).fillColor('#334155');
  if (data.consultations.length === 0) {
    doc.text('No consultations recorded.', 48, y);
    y += 18;
  } else {
    for (const c of data.consultations) {
      doc.font('Helvetica-Bold').text(`${c.consultationDate} — ${c.doctorName}`, 48, y);
      y += 13;
      doc.font('Helvetica').text(`Diagnosis: ${c.diagnosis}`, 56, y, { width: 490 });
      y += 13;
      if (c.treatmentPlan) {
        doc.text(`Plan: ${c.treatmentPlan}`, 56, y, { width: 490 });
        y += 13;
      }
      if (c.followUpDate) {
        doc.fillColor('#0f766e').text(`Follow-up: ${c.followUpDate}`, 56, y);
        doc.fillColor('#334155');
        y += 13;
      }
      y += 6;
    }
  }

  y += 10;
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#0f172a').text('Prescriptions Issued', 48, y);
  y += 16;
  doc.font('Helvetica').fontSize(9).fillColor('#334155');
  if (data.prescriptions.length === 0) {
    doc.text('No prescriptions recorded.', 48, y);
  } else {
    for (const rx of data.prescriptions) {
      doc.font('Helvetica-Bold').text(`${rx.prescriptionCode} (${rx.issuedDate}) — ${rx.doctorName}`, 48, y);
      y += 13;
      doc.font('Helvetica').text(rx.medicines, 56, y, { width: 490 });
      y += 18;
    }
  }

  doc.fillColor('#64748b').font('Helvetica').fontSize(8.5).text(
    'Confidential medical summary generated securely via Vijayalaxmi Hospital Management System.',
    48,
    doc.page.height - 54,
    { width: 499, align: 'center' },
  );

  doc.end();
}
