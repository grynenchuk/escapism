import type { components } from '@/shared/api/schema';

type Schemas = components['schemas'];

export type Contest = Schemas['ContestOut'];
export type ContestInput = Schemas['ContestCreate'];
export type ContestChange = Schemas['ContestUpdate'];
export type ContestPhase = Contest['phase'];
export type Entry = Schemas['EntryOut'];
export type EntryInput = Schemas['EntryCreate'];
export type Ballot = Schemas['Ballot'];
