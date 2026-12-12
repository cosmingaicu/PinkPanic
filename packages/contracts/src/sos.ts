// SOS — PROPUNERE de contract (owner API: Cosmin; client mobil: Eve).
// Manual cap. 29/30: POST /api/sos (creare din Mobile), PATCH /api/sos/:id (status),
// evenimente sos.created / sos.updated. Câmpurile de mai jos sunt propunerea Evei și
// trebuie aprobate de Cosmin înainte de merge (manual: „schema propusă de owner,
// aprobată de consumatori”). Clientul mobil tolerează statusuri necunoscute.
import type { EventEnvelope } from './events';

export type SosCategory = 'medical' | 'lost' | 'security' | 'other';
export type SosStatus = 'new' | 'acknowledged' | 'assigned' | 'resolved' | 'cancelled';

/** Body pentru POST /api/sos */
export interface SosCreateRequest {
  clientRequestId: string; // idempotency: același id trimis de 2 ori -> același SOS
  category: SosCategory;
  message?: string; // max 280 caractere
  location: { nodeId?: string; x?: number; y?: number; label?: string };
  contactOk: boolean; // participantul acceptă să fie contactat
  notifyCrew?: boolean; // anunță și prietenii din Crew (opțional)
  reporterId?: string; // id pseudonim, fără date personale
  simulated: boolean;
}

/** Răspuns 201 la POST /api/sos (și conținutul lui sos.created / sos.updated) */
export interface SosRecord {
  id: string;
  status: SosStatus | string;
  category: SosCategory;
  createdAt: string; // UTC
  updatedAt?: string;
  assignedTeam?: string;
  note?: string; // mesaj scurt de la operator către participant
}

export type SosCreatedEvent = EventEnvelope<'sos.created', SosRecord>;
export type SosUpdatedEvent = EventEnvelope<'sos.updated', SosRecord>;
