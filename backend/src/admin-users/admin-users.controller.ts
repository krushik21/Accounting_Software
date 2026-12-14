import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, type AuthUser } from '../auth/auth-user.js';
import { requestContext } from '../auth/request-context.js';
import { AdminUsersService } from './admin-users.service.js';
import { CreateAdminUserDto, UpdateAdminUserDto } from './dto/admin-user.dto.js';

@ApiTags('admin-users')
@ApiBearerAuth('user')
@Controller('admin-users')
export class AdminUsersController {
  constructor(private readonly admins: AdminUsersService) {}

  @ApiOperation({ summary: 'List all admins (REQ-AUTH-005)' })
  @Get()
  list() {
    return this.admins.list();
  }

  @ApiOperation({ summary: 'Create another admin (REQ-AUTH-005)' })
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateAdminUserDto, @Req() req: Request) {
    return this.admins.create(user.id, dto, requestContext(req));
  }

  @ApiOperation({
    summary:
      'Disable or re-enable an admin; disabling ends their sessions at once (REQ-AUTH-003/005)',
  })
  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateAdminUserDto,
    @Req() req: Request,
  ) {
    return this.admins.setActive(user.id, id, dto.isActive, requestContext(req));
  }
}
