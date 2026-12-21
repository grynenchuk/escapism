import type { components } from '@/shared/api/schema';

// Names for the API's shapes, generated from backend/openapi.json.
type Schemas = components['schemas'];

export type EventItem = Schemas['EventOut'];
export type EventInput = Schemas['EventCreate'];
export type EventImage = Schemas['EventImageOut'];
export type EventType = Schemas['EventType'];
export type EventPrivacy = Schemas['EventPrivacy'];
export type EventFormat = Schemas['EventFormat'];
export type Phase = EventItem['phase'];
export type RegistrationMode = Schemas['RegistrationMode'];
export type Participation = Schemas['ParticipantStatus'];
