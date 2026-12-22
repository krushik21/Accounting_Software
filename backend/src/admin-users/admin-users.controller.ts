import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, type AuthUser } from '../auth/auth-user.js';
import { requestContext } from '../auth/request-context.js';
import { AdminUsersService } from './admin-users.service.js';
import { CreateAdminUserDto, UpdateAdminUserDto } from './dto/admin-user.dto.js';
import { ApiError, ApiNotFound, ApiSuccess, ApiValidationError } from '../common/api-responses.js';
import { EX_USER } from '../common/api-examples.js';

@ApiTags('admin-users')
@ApiBearerAuth('user')
@ApiError(401, 'Not logged in, or the access token has expired or was revoked', 'UNAUTHENTICATED')
@Controller('admin-users')
export class AdminUsersController {
  constructor(private readonly admins: AdminUsersService) {}

  @ApiOperation({ summary: 'List all admins (REQ-AUTH-005)' })
  @ApiSuccess(200, 'All admins', [EX_USER])
  @Get()
  list() {
    return this.admins.list();
  }

  @ApiOperation({ summary: 'Create another admin (REQ-AUTH-005)' })
  @ApiSuccess(201, 'Admin created; they can log in now', EX_USER)
  @ApiValidationError()
  @ApiError(409, 'An admin with this email already exists', 'DUPLICATE')
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateAdminUserDto, @Req() req: Request) {
    return this.admins.create(user.id, dto, requestContext(req));
  }

  @ApiOperation({ summary: 'Unlock an admin who was locked out by wrong passwords (REQ-AUTH-008)' })
  @ApiSuccess(200, 'The admin can sign in again', EX_USER)
  @ApiNotFound('Admin')
  @Post(':id/unlock')
  @HttpCode(200)
  unlock(
    @CurrentUser() user: AuthUser,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request,
  ) {
    return this.admins.unlock(user.id, id, requestContext(req));
  }

  @ApiOperation({
    summary:
      'Disable or re-enable an admin; disabling ends their sessions at once (REQ-AUTH-003/005)',
  })
  @ApiSuccess(200, 'Admin disabled or re-enabled', { ...EX_USER, isActive: false })
  @ApiValidationError()
  @ApiNotFound('Admin')
  @ApiError(
    409,
    'You cannot disable yourself, or the last active admin',
    'CONFLICT_STATE',
    'The last active admin cannot be disabled',
  )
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
