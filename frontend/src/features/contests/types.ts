import type { components } from '@/shared/api/schema';

type Schemas = components['schemas'];

export type Contest = Schemas['ContestOut'];
export type ContestInput = Schemas['ContestCreate'];
export type ContestChange = Schemas['ContestUpdate'];
export type ContestPhase = Contest['phase'];
export type Entry = Schemas['EntryOut'];
export type EntryInput = Schemas['EntryCreate'];
export type Ballot = Schemas['Ballot'];
export type ContestScope = Contest['scope'];
export type EnterBlock = NonNullable<Contest['enter_block']>;
export type Criterion = Schemas['Criterion'];
export type Judge = Schemas['JudgeOut'];
export type AssignedEntry = Schemas['AssignedEntry'];
export type ScoreInput = Schemas['ScoreInput'];
export type ContestAccess = Schemas['ContestAccess'];
export type Qualification = Schemas['QualificationOut'];
