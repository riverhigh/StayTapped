import crypto from 'crypto';
import type { StaffRole, StaffUserRecord } from '../src/shared/types.ts';

const SIGNING_KEY = process.env.SESSION_SIGNING_KEY || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 12 * 3_600_000; // 12 hours
const SSE_TICKET_TTL_MS = 30_000; // 30 seconds, single-use

export interface SessionRecord {
  id: string;
  userId: string;
  propertyId: string | null;
  role: StaffRole;
  createdAt: number;
  expiresAt: number;
}

interface SseTicketRecord {
  ticket: string;
  sessionId: string;
  view: Exclude<string, 'guest'>;
  createdAt: number;
  expiresAt: number;
}

const activeSessions = new Map<string, SessionRecord>();
const sseTickets = new Map<string, SseTicketRecord>();

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash || !password) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const storedBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derived, storedBuf);
  } catch {
    return false;
  }
}

export function timingSafeStringMatch(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signSessionId(sessionId: string): string {
  const sig = crypto.createHmac('sha256', SIGNING_KEY).update(sessionId).digest('hex');
  return `${sessionId}.${sig}`;
}

function verifySignedToken(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [sessionId, sig] = parts;
  if (!sessionId || !sig) return null;
  const expected = crypto.createHmac('sha256', SIGNING_KEY).update(sessionId).digest('hex');
  if (!timingSafeStringMatch(sig, expected)) return null;
  return sessionId;
}

export function createSession(user: StaffUserRecord): { token: string; session: SessionRecord } {
  const now = Date.now();
  const id = crypto.randomBytes(24).toString('hex');
  const session: SessionRecord = {
    id,
    userId: user.id,
    propertyId: user.property_id,
    role: user.role,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };
  activeSessions.set(id, session);
  return { token: signSessionId(id), session };
}

export function getSessionFromToken(rawToken: string | undefined): SessionRecord | null {
  if (!rawToken) return null;
  const sessionId = verifySignedToken(rawToken);
  if (!sessionId) return null;
  const session = activeSessions.get(sessionId);
  if (!session) return null;
  if (session.expiresAt < Date.now()) {
    activeSessions.delete(sessionId);
    return null;
  }
  return session;
}

export function revokeSession(rawToken: string | undefined): void {
  if (!rawToken) return;
  const sessionId = verifySignedToken(rawToken);
  if (sessionId) activeSessions.delete(sessionId);
}

export function revokeUserSessions(userId: string): void {
  for (const [id, sess] of activeSessions.entries()) {
    if (sess.userId === userId) activeSessions.delete(id);
  }
}

export function issueSseTicket(sessionId: string, view: string): string {
  const now = Date.now();
  // Prune expired tickets
  for (const [k, t] of sseTickets.entries()) {
    if (t.expiresAt < now) sseTickets.delete(k);
  }
  const ticket = crypto.randomBytes(20).toString('hex');
  sseTickets.set(ticket, {
    ticket,
    sessionId,
    view,
    createdAt: now,
    expiresAt: now + SSE_TICKET_TTL_MS,
  });
  return ticket;
}

export function consumeSseTicket(ticket: string | undefined): { session: SessionRecord; view: string } | null {
  if (!ticket) return null;
  const record = sseTickets.get(ticket);
  if (!record) return null;
  sseTickets.delete(ticket); // Single-use ticket
  if (record.expiresAt < Date.now()) return null;
  const session = activeSessions.get(record.sessionId);
  if (!session || session.expiresAt < Date.now()) return null;
  return { session, view: record.view };
}

export function parseBearerToken(authHeader: string | undefined): string | undefined {
  if (!authHeader) return undefined;
  const [scheme, value] = authHeader.split(' ');
  if (scheme !== 'Bearer' || !value) return undefined;
  return value.trim();
}
