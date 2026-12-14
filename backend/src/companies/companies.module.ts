import { Module } from '@nestjs/common';
import { CompaniesController } from './companies.controller.js';
import { CompaniesService } from './companies.service.js';
import { CompanySyncHandler } from './company-sync.handler.js';

@Module({ controllers: [CompaniesController], providers: [CompaniesService, CompanySyncHandler] })
export class CompaniesModule {}
