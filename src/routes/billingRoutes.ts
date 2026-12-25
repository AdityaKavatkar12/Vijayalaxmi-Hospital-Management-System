import { Router } from 'express';
import { z } from 'zod';
import { desc, eq, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  invoices,
  invoiceItems,
  payments,
  concessions,
  patients,
  hospitalSettings,
} from '../db/schema.ts';
import { isStaffApproved, requireAuth, requireRole, type AuthRequest } from '../middleware/auth.ts';
import {
  calculateInvoiceTotals,
  computeConcessionAmount,
  formatSequentialCode,
} from '../lib/hospitalRules.ts';
import { recordAudit } from '../services/auditService.ts';
import { streamInvoiceOrReceiptPdf } from '../services/pdfService.ts';

export const billingRouter = Router();

billingRouter.get('/invoices', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.authUser!;
    if (user.role === 'doctor') {
      res.status(403).json({ error: 'Billing records are restricted to patients, billing staff, and administrators.' });
      return;
    }
    if (user.role === 'staff' && (!isStaffApproved(user) || !user.staffCanManageBilling)) {
      res.status(403).json({ error: 'Your nurse/staff account is awaiting administrator approval.' });
      return;
    }

    const baseQuery = db
      .select({
        id: invoices.id,
        invoiceNumber: invoices.invoiceNumber,
        patientId: invoices.patientId,
        patientCode: patients.patientCode,
        patientName: patients.name,
        appointmentId: invoices.appointmentId,
        issuedDate: invoices.issuedDate,
        subtotal: invoices.subtotal,
        discountAmount: invoices.discountAmount,
        concessionAmount: invoices.concessionAmount,
        taxPercent: invoices.taxPercent,
        taxAmount: invoices.taxAmount,
        totalAmount: invoices.totalAmount,
        paidAmount: invoices.paidAmount,
        status: invoices.status,
        notes: invoices.notes,
        createdAt: invoices.createdAt,
      })
      .from(invoices)
      .innerJoin(patients, eq(invoices.patientId, patients.id));

    let rows;
    if (user.role === 'patient') {
      if (!user.patientProfileId) {
        res.json({ invoices: [] });
        return;
      }
      rows = await baseQuery
        .where(eq(invoices.patientId, user.patientProfileId))
        .orderBy(desc(invoices.issuedDate), desc(invoices.id));
    } else {
      rows = await baseQuery.orderBy(desc(invoices.issuedDate), desc(invoices.id));
    }

    const [allItems, allPayments, allConcessions] = await Promise.all([
      db.select().from(invoiceItems),
      db.select().from(payments).orderBy(desc(payments.createdAt)),
      db.select().from(concessions).orderBy(desc(concessions.createdAt)),
    ]);

    const itemsByInv = new Map<number, typeof allItems>();
    const paymentsByInv = new Map<number, typeof allPayments>();
    const concessionsByInv = new Map<number, typeof allConcessions>();

    for (const i of allItems) {
      const list = itemsByInv.get(i.invoiceId) ?? [];
      list.push(i);
      itemsByInv.set(i.invoiceId, list);
    }
    for (const p of allPayments) {
      const list = paymentsByInv.get(p.invoiceId) ?? [];
      list.push(p);
      paymentsByInv.set(p.invoiceId, list);
    }
    for (const c of allConcessions) {
      const list = concessionsByInv.get(c.invoiceId) ?? [];
      list.push(c);
      concessionsByInv.set(c.invoiceId, list);
    }

    res.json({
      invoices: rows.map((inv) => ({
        ...inv,
        items: itemsByInv.get(inv.id) ?? [],
        payments: paymentsByInv.get(inv.id) ?? [],
        concessions: concessionsByInv.get(inv.id) ?? [],
      })),
    });
  } catch (err) {
    console.error('Error loading invoices:', err);
    res.status(500).json({ error: 'Unable to load invoices.' });
  }
});

billingRouter.post(
  '/invoices',
  requireAuth,
  requireRole('admin', 'staff'),
  async (req: AuthRequest, res) => {
    const user = req.authUser!;
    if (user.role === 'staff' && !user.staffCanManageBilling) {
      res.status(403).json({ error: 'Your staff account cannot create invoices.' });
      return;
    }

    const schema = z.object({
      patientId: z.number().int().positive(),
      appointmentId: z.number().int().positive().optional().nullable(),
      discountAmount: z.number().nonnegative().max(100000).optional().default(0),
      taxPercent: z.number().nonnegative().max(50).optional().default(0),
      notes: z.string().trim().max(500).optional().default(''),
      items: z
        .array(
          z.object({
            description: z.string().trim().min(2).max(200),
            quantity: z.number().int().min(1).max(100),
            unitAmount: z.number().nonnegative().max(500000),
          }),
        )
        .min(1),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid invoice details.', issues: parsed.error.issues });
      return;
    }

    try {
      const [pat] = await db
        .select()
        .from(patients)
        .where(eq(patients.id, parsed.data.patientId))
        .limit(1);
      if (!pat) {
        res.status(404).json({ error: 'Patient not found.' });
        return;
      }

      const totals = calculateInvoiceTotals(parsed.data.items, {
        discountAmount: parsed.data.discountAmount,
        taxPercent: parsed.data.taxPercent,
        paidAmount: 0,
      });

      const created = await db.transaction(async (tx) => {
        const year = new Date().getUTCFullYear();
        const countRes = await tx.select({ count: sql<number>`count(*)::int` }).from(invoices);
        const invNum = formatSequentialCode(`INV-${year}-`, (countRes[0]?.count ?? 0) + 1, 4);

        const [inv] = await tx
          .insert(invoices)
          .values({
            invoiceNumber: invNum,
            patientId: pat.id,
            appointmentId: parsed.data.appointmentId ?? null,
            issuedDate: new Date().toISOString().slice(0, 10),
            subtotal: totals.subtotal.toFixed(2),
            discountAmount: totals.discountAmount.toFixed(2),
            concessionAmount: '0.00',
            taxPercent: parsed.data.taxPercent.toFixed(2),
            taxAmount: totals.taxAmount.toFixed(2),
            totalAmount: totals.totalAmount.toFixed(2),
            paidAmount: '0.00',
            status: totals.status,
            notes: parsed.data.notes,
            createdByUserId: user.id,
          })
          .returning();

        const items = await tx
          .insert(invoiceItems)
          .values(
            parsed.data.items.map((item) => ({
              invoiceId: inv.id,
              description: item.description,
              quantity: item.quantity,
              unitAmount: item.unitAmount.toFixed(2),
              lineTotal: (item.quantity * item.unitAmount).toFixed(2),
            })),
          )
          .returning();

        return { ...inv, items };
      });

      await recordAudit({
        actorUserId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        action: 'INVOICE_CREATED',
        resourceType: 'invoice',
        resourceId: created.invoiceNumber,
        metadata: { totalAmount: created.totalAmount },
      });

      res.status(201).json({ invoice: created });
    } catch (err) {
      console.error('Invoice creation error:', err);
      res.status(500).json({ error: 'Unable to create invoice.' });
    }
  },
);

billingRouter.post(
  '/invoices/:id/payments',
  requireAuth,
  requireRole('admin', 'staff'),
  async (req: AuthRequest, res) => {
    const user = req.authUser!;
    if (user.role === 'staff' && !user.staffCanManageBilling) {
      res.status(403).json({ error: 'Your staff account cannot record payments.' });
      return;
    }

    const invoiceId = Number(req.params.id);
    const schema = z.object({
      amount: z.number().positive().max(1000000),
      method: z.enum(['cash', 'bank_transfer', 'cheque', 'upi_offline']),
      referenceNumber: z.string().trim().max(80).optional().default(''),
      notes: z.string().trim().max(300).optional().default(''),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !Number.isInteger(invoiceId) || invoiceId <= 0) {
      res.status(400).json({ error: 'Invalid payment details.' });
      return;
    }

    try {
      const result = await db.transaction(async (tx) => {
        const [inv] = await tx.select().from(invoices).where(eq(invoices.id, invoiceId)).limit(1);
        if (!inv) return { error: 'Invoice not found.', status: 404 as const };
        if (inv.status === 'cancelled' || inv.status === 'refunded') {
          return { error: `Cannot record payment on ${inv.status} invoice.`, status: 409 as const };
        }

        const total = Number(inv.totalAmount);
        const alreadyPaid = Number(inv.paidAmount);
        const remaining = Math.max(0, Math.round((total - alreadyPaid) * 100) / 100);
        if (parsed.data.amount > remaining + 0.009) {
          return {
            error: `Payment exceeds remaining balance due (${remaining.toFixed(2)}).`,
            status: 400 as const,
          };
        }

        const year = new Date().getUTCFullYear();
        const countRes = await tx.select({ count: sql<number>`count(*)::int` }).from(payments);
        const receiptNumber = formatSequentialCode(`RCP-${year}-`, (countRes[0]?.count ?? 0) + 1, 4);

        const [payment] = await tx
          .insert(payments)
          .values({
            receiptNumber,
            invoiceId: inv.id,
            amount: parsed.data.amount.toFixed(2),
            method: parsed.data.method,
            paymentDate: new Date().toISOString().slice(0, 10),
            referenceNumber: parsed.data.referenceNumber,
            status: 'recorded',
            notes: parsed.data.notes,
            recordedByUserId: user.id,
          })
          .returning();

        const newPaid = Math.round((alreadyPaid + parsed.data.amount) * 100) / 100;
        const newStatus = newPaid >= total ? 'paid' : 'partially_paid';

        const [updatedInv] = await tx
          .update(invoices)
          .set({
            paidAmount: newPaid.toFixed(2),
            status: newStatus,
            updatedAt: new Date(),
          })
          .where(eq(invoices.id, inv.id))
          .returning();

        return { payment, invoice: updatedInv, status: 201 as const };
      });

      if ('error' in result) {
        res.status(result.status).json({ error: result.error });
        return;
      }

      await recordAudit({
        actorUserId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        action: 'PAYMENT_RECORDED',
        resourceType: 'payment',
        resourceId: result.payment.receiptNumber,
        metadata: { amount: result.payment.amount, method: result.payment.method },
      });

      res.status(201).json({ payment: result.payment, invoice: result.invoice });
    } catch (err) {
      console.error('Payment recording failed:', err);
      res.status(500).json({ error: 'Unable to record manual payment.' });
    }
  },
);

billingRouter.post(
  '/invoices/:id/concessions',
  requireAuth,
  requireRole('admin', 'staff'),
  async (req: AuthRequest, res) => {
    const invoiceId = Number(req.params.id);
    const schema = z.object({
      type: z.enum(['fixed', 'percentage']),
      value: z.number().positive().max(100000),
      reason: z.string().trim().min(5).max(400),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !Number.isInteger(invoiceId) || invoiceId <= 0) {
      res.status(400).json({ error: 'Invalid concession details.' });
      return;
    }

    try {
      const user = req.authUser!;
      const [inv] = await db.select().from(invoices).where(eq(invoices.id, invoiceId)).limit(1);
      if (!inv) {
        res.status(404).json({ error: 'Invoice not found.' });
        return;
      }

      const computed = computeConcessionAmount(Number(inv.subtotal), parsed.data.type, parsed.data.value);
      const autoApprove = user.role === 'admin';

      const result = await db.transaction(async (tx) => {
        const [conc] = await tx
          .insert(concessions)
          .values({
            invoiceId: inv.id,
            type: parsed.data.type,
            value: parsed.data.value.toFixed(2),
            computedAmount: computed.toFixed(2),
            reason: parsed.data.reason,
            status: autoApprove ? 'approved' : 'pending',
            requestedByUserId: user.id,
            approvedByUserId: autoApprove ? user.id : null,
            approvedAt: autoApprove ? new Date() : null,
          })
          .returning();

        if (autoApprove) {
          const items = await tx
            .select()
            .from(invoiceItems)
            .where(eq(invoiceItems.invoiceId, inv.id));
          const allConc = await tx
            .select()
            .from(concessions)
            .where(eq(concessions.invoiceId, inv.id));
          const totalConc = allConc
            .filter((c) => c.status === 'approved')
            .reduce((sum, c) => sum + Number(c.computedAmount), 0);

          const recalc = calculateInvoiceTotals(
            items.map((it) => ({ quantity: it.quantity, unitAmount: Number(it.unitAmount) })),
            {
              discountAmount: Number(inv.discountAmount),
              concessionAmount: totalConc,
              taxPercent: Number(inv.taxPercent),
              paidAmount: Number(inv.paidAmount),
            },
          );

          await tx
            .update(invoices)
            .set({
              concessionAmount: recalc.concessionAmount.toFixed(2),
              taxAmount: recalc.taxAmount.toFixed(2),
              totalAmount: recalc.totalAmount.toFixed(2),
              status: recalc.status,
              updatedAt: new Date(),
            })
            .where(eq(invoices.id, inv.id));
        }

        return conc;
      });

      await recordAudit({
        actorUserId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        action: autoApprove ? 'CONCESSION_APPROVED' : 'CONCESSION_REQUESTED',
        resourceType: 'concession',
        resourceId: result.id,
        metadata: { invoiceId: inv.id, computedAmount: result.computedAmount },
      });

      res.status(201).json({ concession: result });
    } catch (err) {
      console.error('Concession error:', err);
      res.status(500).json({ error: 'Unable to submit concession request.' });
    }
  },
);

billingRouter.post(
  '/concessions/:id/decide',
  requireAuth,
  requireRole('admin'),
  async (req: AuthRequest, res) => {
    const concessionId = Number(req.params.id);
    const schema = z.object({ decision: z.enum(['approved', 'rejected']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !Number.isInteger(concessionId) || concessionId <= 0) {
      res.status(400).json({ error: 'Invalid concession decision.' });
      return;
    }

    try {
      const user = req.authUser!;
      const updated = await db.transaction(async (tx) => {
        const [conc] = await tx.select().from(concessions).where(eq(concessions.id, concessionId)).limit(1);
        if (!conc || conc.status !== 'pending') return null;

        const [decided] = await tx
          .update(concessions)
          .set({
            status: parsed.data.decision,
            approvedByUserId: user.id,
            approvedAt: new Date(),
          })
          .where(eq(concessions.id, concessionId))
          .returning();

        if (parsed.data.decision === 'approved') {
          const [inv] = await tx.select().from(invoices).where(eq(invoices.id, conc.invoiceId)).limit(1);
          const items = await tx.select().from(invoiceItems).where(eq(invoiceItems.invoiceId, inv.id));
          const allConc = await tx.select().from(concessions).where(eq(concessions.invoiceId, inv.id));
          const totalConc = allConc
            .filter((c) => c.status === 'approved')
            .reduce((sum, c) => sum + Number(c.computedAmount), 0);

          const recalc = calculateInvoiceTotals(
            items.map((it) => ({ quantity: it.quantity, unitAmount: Number(it.unitAmount) })),
            {
              discountAmount: Number(inv.discountAmount),
              concessionAmount: totalConc,
              taxPercent: Number(inv.taxPercent),
              paidAmount: Number(inv.paidAmount),
            },
          );

          await tx
            .update(invoices)
            .set({
              concessionAmount: recalc.concessionAmount.toFixed(2),
              taxAmount: recalc.taxAmount.toFixed(2),
              totalAmount: recalc.totalAmount.toFixed(2),
              status: recalc.status,
              updatedAt: new Date(),
            })
            .where(eq(invoices.id, inv.id));
        }

        return decided;
      });

      if (!updated) {
        res.status(404).json({ error: 'Pending concession not found.' });
        return;
      }

      await recordAudit({
        actorUserId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        action: `CONCESSION_${parsed.data.decision.toUpperCase()}`,
        resourceType: 'concession',
        resourceId: updated.id,
      });

      res.json({ concession: updated });
    } catch (err) {
      console.error('Concession decision failed:', err);
      res.status(500).json({ error: 'Unable to update concession decision.' });
    }
  },
);

// Traceable payment reversal (never deletes financial records!)
billingRouter.post(
  '/payments/:id/reverse',
  requireAuth,
  requireRole('admin'),
  async (req: AuthRequest, res) => {
    const paymentId = Number(req.params.id);
    if (!Number.isInteger(paymentId) || paymentId <= 0) {
      res.status(400).json({ error: 'Invalid payment ID.' });
      return;
    }

    try {
      const user = req.authUser!;
      const result = await db.transaction(async (tx) => {
        const [pmt] = await tx.select().from(payments).where(eq(payments.id, paymentId)).limit(1);
        if (!pmt || pmt.status === 'reversed') return null;

        const [reversed] = await tx
          .update(payments)
          .set({ status: 'reversed' })
          .where(eq(payments.id, paymentId))
          .returning();

        const [inv] = await tx.select().from(invoices).where(eq(invoices.id, pmt.invoiceId)).limit(1);
        const activePmts = await tx.select().from(payments).where(eq(payments.invoiceId, inv.id));
        const newPaid = activePmts
          .filter((p) => p.status === 'recorded')
          .reduce((sum, p) => sum + Number(p.amount), 0);

        const total = Number(inv.totalAmount);
        const newStatus = newPaid <= 0 ? 'unpaid' : newPaid >= total ? 'paid' : 'partially_paid';

        await tx
          .update(invoices)
          .set({ paidAmount: newPaid.toFixed(2), status: newStatus, updatedAt: new Date() })
          .where(eq(invoices.id, inv.id));

        return reversed;
      });

      if (!result) {
        res.status(404).json({ error: 'Active payment not found.' });
        return;
      }

      await recordAudit({
        actorUserId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        action: 'PAYMENT_REVERSED',
        resourceType: 'payment',
        resourceId: result.receiptNumber,
      });

      res.json({ payment: result });
    } catch (err) {
      console.error('Payment reversal failed:', err);
      res.status(500).json({ error: 'Unable to reverse payment.' });
    }
  },
);

async function handleInvoicePdf(
  req: AuthRequest,
  res: import('express').Response,
  mode: 'invoice' | 'receipt',
): Promise<void> {
  const invoiceId = Number(req.params.id);
  if (!Number.isInteger(invoiceId) || invoiceId <= 0) {
    res.status(400).json({ error: 'Invalid invoice identifier.' });
    return;
  }
  try {
    const [invRow] = await db
      .select({
        id: invoices.id,
        invoiceNumber: invoices.invoiceNumber,
        patientId: invoices.patientId,
        patientCode: patients.patientCode,
        patientName: patients.name,
        patientPhone: patients.phone,
        patientCity: patients.city,
        issuedDate: invoices.issuedDate,
        subtotal: invoices.subtotal,
        discountAmount: invoices.discountAmount,
        concessionAmount: invoices.concessionAmount,
        taxPercent: invoices.taxPercent,
        taxAmount: invoices.taxAmount,
        totalAmount: invoices.totalAmount,
        paidAmount: invoices.paidAmount,
        status: invoices.status,
        notes: invoices.notes,
      })
      .from(invoices)
      .innerJoin(patients, eq(invoices.patientId, patients.id))
      .where(eq(invoices.id, invoiceId))
      .limit(1);

    if (!invRow) {
      res.status(404).json({ error: 'Invoice not found.' });
      return;
    }

    const user = req.authUser!;
    const allowed =
      user.role === 'admin' ||
      (user.role === 'staff' && user.staffCanManageBilling) ||
      (user.role === 'patient' && user.patientProfileId === invRow.patientId);

    if (!allowed) {
      await recordAudit({
        actorUserId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        action: mode === 'receipt' ? 'RECEIPT_PDF_ACCESS_DENIED' : 'INVOICE_PDF_ACCESS_DENIED',
        resourceType: 'invoice',
        resourceId: invRow.invoiceNumber,
        status: 'denied',
      });
      res.status(403).json({ error: 'You are not authorized to access this billing document.' });
      return;
    }

    const [items, pmts, settingsRows] = await Promise.all([
      db.select().from(invoiceItems).where(eq(invoiceItems.invoiceId, invoiceId)),
      db.select().from(payments).where(eq(payments.invoiceId, invoiceId)).orderBy(desc(payments.createdAt)),
      db.select().from(hospitalSettings).limit(1),
    ]);
    const settings = settingsRows[0];
    const totalAmount = Number(invRow.totalAmount);
    const paidAmount = Number(invRow.paidAmount);

    await recordAudit({
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: mode === 'receipt' ? 'RECEIPT_PDF_DOWNLOADED' : 'INVOICE_PDF_DOWNLOADED',
      resourceType: 'invoice',
      resourceId: invRow.invoiceNumber,
    });

    streamInvoiceOrReceiptPdf(res, {
      hospitalName: settings?.hospitalName ?? 'Vijayalaxmi Hospital',
      hospitalAddress: settings?.address ?? '',
      hospitalPhone: settings?.phonePrimary ?? '',
      hospitalEmail: settings?.email ?? '',
      currency: settings?.currency ?? 'INR',
      invoiceNumber: invRow.invoiceNumber,
      issuedDate: invRow.issuedDate,
      status: invRow.status,
      patientCode: invRow.patientCode,
      patientName: invRow.patientName,
      patientPhone: invRow.patientPhone,
      patientCity: invRow.patientCity,
      subtotal: Number(invRow.subtotal),
      discountAmount: Number(invRow.discountAmount),
      concessionAmount: Number(invRow.concessionAmount),
      taxPercent: Number(invRow.taxPercent),
      taxAmount: Number(invRow.taxAmount),
      totalAmount,
      paidAmount,
      balanceDue: Math.max(0, Math.round((totalAmount - paidAmount) * 100) / 100),
      notes: invRow.notes,
      items: items.map((i) => ({
        description: i.description,
        quantity: i.quantity,
        unitAmount: Number(i.unitAmount),
        lineTotal: Number(i.lineTotal),
      })),
      payments: pmts.map((p) => ({
        receiptNumber: p.receiptNumber,
        paymentDate: p.paymentDate,
        method: p.method,
        referenceNumber: p.referenceNumber,
        amount: Number(p.amount),
        status: p.status,
      })),
      mode,
    });
  } catch (err) {
    console.error('Billing PDF error:', err);
    res.status(500).json({ error: 'Unable to generate billing PDF.' });
  }
}

billingRouter.get('/invoices/:id/pdf', requireAuth, async (req: AuthRequest, res) => {
  await handleInvoicePdf(req, res, 'invoice');
});

billingRouter.get('/invoices/:id/receipt', requireAuth, async (req: AuthRequest, res) => {
  await handleInvoicePdf(req, res, 'receipt');
});
