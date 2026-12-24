/**
 * Thrown as the last step of a save that is only being tried out: the transaction rolls back, so
 * every check a real save makes has run and nothing is kept.
 */
export class DryRun extends Error {}

export interface SaveOptions {
  dryRun?: boolean;
}
