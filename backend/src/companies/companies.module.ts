import { Module } from '@nestjs/common';
import { AccountingEngineModule } from '../accounting-engine/accounting-engine.module.js';
import { CompaniesController } from './companies.controller.js';
import { CompaniesService } from './companies.service.js';
import { CompanySyncHandler } from './company-sync.handler.js';

@Module({
  imports: [AccountingEngineModule],
  controllers: [CompaniesController], providers: [CompaniesService, CompanySyncHandler],
})
export class CompaniesModule {}
