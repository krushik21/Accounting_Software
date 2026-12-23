import { Controller, Get, Post, Req } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, type AuthUser } from '../auth/auth-user.js';
import { requestContext } from '../auth/request-context.js';
import { DemoService } from './demo.service.js';

/** Testing only, so it is left out of the API documentation. Needs a login like every route. */
@ApiExcludeController()
@Controller('demo/parties')
export class DemoController {
  constructor(private readonly demo: DemoService) {}

  @Get()
  status() {
    return { enabled: this.demo.enabled() };
  }

  @Post()
  add(@CurrentUser() u: AuthUser, @Req() req: Request) {
    return this.demo.add(u.id, requestContext(req));
  }
}
