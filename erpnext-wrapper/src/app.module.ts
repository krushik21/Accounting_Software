import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ConnectionStoreModule, ConnectionsModule } from './connections/connections.module.js';
import { TenantContextInterceptor } from './connections/tenant-context.interceptor.js';
import { ServiceAuthGuard } from './auth/service-auth.guard.js';
import { CorrelationIdMiddleware } from './common/correlation-id.middleware.js';
import { HttpExceptionFilter } from './common/http-exception.filter.js';
import { ResponseEnvelopeInterceptor } from './common/response-envelope.interceptor.js';
import { validateEnv } from './config/env.schema.js';
import { CompaniesModule } from './companies/companies.module.js';
import { CustomersModule } from './customers/customers.module.js';
import { ItemsModule } from './items/items.module.js';
import { MastersModule } from './masters/masters.module.js';
import { HealthModule } from './health/health.module.js';
import { PartiesModule } from './parties/parties.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { PurchaseModule } from './purchase/purchase.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { AccountsModule } from './accounts/accounts.module.js';
import { JournalsModule } from './journals/journals.module.js';
import { OpeningModule } from './opening/opening.module.js';
import { SalesModule } from './sales/sales.module.js';
import { SuppliersModule } from './suppliers/suppliers.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true, validate: validateEnv }),
    PrismaModule,
    ConnectionStoreModule,
    ConnectionsModule,
    HealthModule,
    CompaniesModule,
    MastersModule,
    ItemsModule,
    PartiesModule,
    SuppliersModule,
    CustomersModule,
    PurchaseModule,
    SalesModule,
    AccountsModule,
    JournalsModule,
    OpeningModule,
    ReportsModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ServiceAuthGuard },
    { provide: APP_INTERCEPTOR, useClass: TenantContextInterceptor },
    { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(CorrelationIdMiddleware).forRoutes('*path');
  }
}
