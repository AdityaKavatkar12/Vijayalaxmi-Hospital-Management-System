import { db } from '../db/index.ts';
import { auditLogs } from '../db/schema.ts';

const REDACTED_KEYS = new Set([
  'password',
  'passwordHash',
  'token',
  'authorization',
  'secret',
  'clinicalNotes',
  'diagnosis',
]);

function sanitizeMetadata(input: Record<string, unknown>): Record<string, unknown> {
  const safe: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (REDACTED_KEYS.has(k)) continue;
    if (typeof v === 'string' && v.length > 200) {
      safe[k] = `${v.slice(0, 200)}...`;
    } else {
      safe[k] = v;
    }
  }
  return safe;
}

export async function recordAudit(params: {
  actorUserId?: number | null;
  actorEmail?: string;
  actorRole?: string;
  action: string;
  resourceType: string;
  resourceId?: string | number;
  status?: 'success' | 'denied' | 'failure';
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      actorUserId: params.actorUserId ?? null,
      actorEmail: params.actorEmail ?? 'system',
      actorRole: params.actorRole ?? 'system',
      action: params.action,
      resourceType: params.resourceType,
      resourceId: params.resourceId !== undefined ? String(params.resourceId) : '',
      status: params.status ?? 'success',
      metadata: JSON.stringify(sanitizeMetadata(params.metadata ?? {})),
    });
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}
