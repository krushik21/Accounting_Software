import { Module } from '@nestjs/common';
import { ErpNextClient } from './erpnext.client.js';

@Module({ providers: [ErpNextClient], exports: [ErpNextClient] })
export class ErpNextModule {}
