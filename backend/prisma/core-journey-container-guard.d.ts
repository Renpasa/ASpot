export const REFUSAL_PREFIX: string;
export const LABEL_TEST_ONLY: string;
export const LABEL_OWNER_ID: string;
export const LABEL_DATABASE: string;

export interface CoreJourneyDatabaseTarget {
  host: string;
  port: number;
  database: string;
}

export function parseCoreJourneyDatabaseTarget(env?: NodeJS.ProcessEnv): CoreJourneyDatabaseTarget;
export function assertCoreJourneyDatabaseTarget(env?: NodeJS.ProcessEnv): void;
export function assertCoreJourneyDisposableTarget(env?: NodeJS.ProcessEnv): void;
