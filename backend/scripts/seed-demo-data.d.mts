export interface SeedApi {
  get(path: string): Promise<unknown>;
  post(path: string, body?: object): Promise<unknown>;
  /** Lets the background sync finish (tests); the real script just waits. */
  settle?(): Promise<unknown>;
}
export function seedDemo(
  api: SeedApi,
  log?: (message: string) => void,
  opts?: { bulk?: number; force?: boolean },
): Promise<string[]>;
