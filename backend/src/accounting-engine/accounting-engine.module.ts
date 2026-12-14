import { Module } from '@nestjs/common';
import { AccountingEngineClient } from './accounting-engine.client.js';

@Module({ providers: [AccountingEngineClient], exports: [AccountingEngineClient] })
export class AccountingEngineModule {}
