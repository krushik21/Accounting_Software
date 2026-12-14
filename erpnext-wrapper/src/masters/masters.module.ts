import { Module } from '@nestjs/common';
import { ErpNextModule } from '../erpnext/erpnext.module.js';
import { MastersController } from './masters.controller.js';
import { MastersService } from './masters.service.js';

@Module({ imports: [ErpNextModule], controllers: [MastersController], providers: [MastersService] })
export class MastersModule {}
