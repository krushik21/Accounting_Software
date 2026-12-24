import { companyContextMiddleware } from './common/company-context.js';
import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { CorrelationIdMiddleware } from './common/correlation-id.middleware.js';
import { HttpExceptionFilter } from './common/http-exception.filter.js';
import { ResponseEnvelopeInterceptor } from './common/response-envelope.interceptor.js';
import { validateEnv } from './config/env.schema.js';
import { AdminUsersModule } from './admin-users/admin-users.module.js';
import { AuditModule } from './audit/audit.module.js';
import { AuthModule } from './auth/auth.module.js';
import { CompaniesModule } from './companies/companies.module.js';
import { CustomersModule } from './customers/customers.module.js';
import { DemoModule } from './demo/demo.module.js';
import { HealthModule } from './health/health.module.js';
import { AccountsModule } from './accounts/accounts.module.js';
import { JournalsModule } from './journals/journals.module.js';
import { OpeningModule } from './opening/opening.module.js';
import { ImportsModule } from './imports/imports.module.js';
import { ItemsModule } from './items/items.module.js';
import { MastersModule } from './masters/masters.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { PurchaseModule } from './purchase/purchase.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { SalesModule } from './sales/sales.module.js';
import { SuppliersModule } from './suppliers/suppliers.module.js';
import { SyncModule } from './sync/sync.module.js';

// AuthModule registers a global guard: every route needs an admin login unless marked @Public() (REQ-AUTH-001).
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true, validate: validateEnv }),
    PrismaModule,
    AuditModule,
    AuthModule,
    SyncModule,
    AdminUsersModule,
    CompaniesModule,
    MastersModule,
    ItemsModule,
    SuppliersModule,
    CustomersModule,
    PurchaseModule,
    SalesModule,
    ReportsModule,
    AccountsModule,
    JournalsModule,
    OpeningModule,
    ImportsModule,
    DemoModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(CorrelationIdMiddleware, companyContextMiddleware).forRoutes('*path');
  }
}
