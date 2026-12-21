import type { components } from '@/shared/api/schema';

type Schemas = components['schemas'];

export type Honours = Schemas['HonoursOut'];
export type Achievement = Schemas['AchievementItemOut'];
export type Award = Schemas['AwardOut'];
export type UserTitle = Schemas['UserTitleOut'];
export type Certificate = Schemas['CertificateOut'];
export type Decision = Schemas['Decision'];
export type Decisions = Schemas['DecisionsOut'];
