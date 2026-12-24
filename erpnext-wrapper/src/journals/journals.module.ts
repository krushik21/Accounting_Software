import { Module } from '@nestjs/common';
import { ErpNextModule } from '../erpnext/erpnext.module.js';
import { JournalsController } from './journals.controller.js';
import { JournalsService } from './journals.service.js';

@Module({
  imports: [ErpNextModule],
  controllers: [JournalsController],
  providers: [JournalsService],
})
export class JournalsModule {}
