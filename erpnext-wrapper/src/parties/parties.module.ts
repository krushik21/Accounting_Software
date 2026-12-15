import { Module } from '@nestjs/common';
import { ErpNextModule } from '../erpnext/erpnext.module.js';
import { PartyLinksService } from './party-links.service.js';

/** SHARED party helpers (customers and suppliers): ERPNext Address and Contact links. */
@Module({ imports: [ErpNextModule], providers: [PartyLinksService], exports: [PartyLinksService] })
export class PartiesModule {}
