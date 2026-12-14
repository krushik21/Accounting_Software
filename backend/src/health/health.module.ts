import { Module } from '@nestjs/common';
import { AccountingEngineModule } from '../accounting-engine/accounting-engine.module.js';
import { HealthController } from './health.controller.js';

@Module({ imports: [AccountingEngineModule], controllers: [HealthController] })
export class HealthModule {}
