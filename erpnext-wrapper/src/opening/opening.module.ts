import { Module } from '@nestjs/common';
import { ErpNextModule } from '../erpnext/erpnext.module.js';
import { OpeningController } from './opening.controller.js';
import { OpeningService } from './opening.service.js';

@Module({
  imports: [ErpNextModule],
  controllers: [OpeningController],
  providers: [OpeningService],
})
export class OpeningModule {}
