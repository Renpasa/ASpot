export const SAFE_CONTAINER_ID: string;
export const SAFE_OWNER_ID: string;
export const SAFE_FIXTURE_SECRET: string;
export const CONTEXT_FIXTURE_SECRET: string;
export function safeInspect(): Record<string, unknown>;
export function buildScenarioOutput(scenario: string): string;
export function buildContextScenarioOutput(scenario: string, name?: string): string;
