import { Global, Module } from '@nestjs/common';
import { ErpNextModule } from '../erpnext/erpnext.module.js';
import { ConnectionStore } from './connection.store.js';
import { ConnectionsController } from './connections.controller.js';
import { ConnectionsService } from './connections.service.js';
import { SiteService } from './site.service.js';

@Global()
@Module({ providers: [ConnectionStore], exports: [ConnectionStore] })
export class ConnectionStoreModule {}

@Module({
  imports: [ErpNextModule],
  controllers: [ConnectionsController],
  providers: [ConnectionsService, SiteService],
})
export class ConnectionsModule {}
