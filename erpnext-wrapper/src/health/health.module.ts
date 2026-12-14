import { Module } from '@nestjs/common';
import { ErpNextModule } from '../erpnext/erpnext.module.js';
import { HealthController } from './health.controller.js';

@Module({ imports: [ErpNextModule], controllers: [HealthController] })
export class HealthModule {}
