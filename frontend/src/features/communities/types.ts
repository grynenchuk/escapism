import type { components } from '@/shared/api/schema';

// Names for the API's shapes, generated from backend/openapi.json.
type Schemas = components['schemas'];

export type Community = Schemas['CommunityOut'];
export type Member = Schemas['MemberOut'];
export type Privacy = Schemas['CommunityPrivacy'];
export type MemberRole = Schemas['MemberRole'];
export type MemberStatus = Schemas['MemberStatus'];
export type MemberUpdate = Schemas['MemberUpdate'];
export type ImageSlotKind = Schemas['CommunityImageKind'];
