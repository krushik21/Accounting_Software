import { Injectable } from '@nestjs/common';
import type { SyncHandler } from './sync.types.js';

@Injectable()
export class SyncRegistry {
  private readonly handlers = new Map<string, SyncHandler>();

  register(handler: SyncHandler): void {
    this.handlers.set(handler.entityType, handler);
  }

  get(entityType: string): SyncHandler | undefined {
    return this.handlers.get(entityType);
  }
}
