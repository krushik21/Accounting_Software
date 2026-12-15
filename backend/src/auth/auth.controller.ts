import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { AuthService } from './auth.service.js';
import { CurrentUser, type AuthUser } from './auth-user.js';
import { LoginDto, RefreshDto } from './dto/auth.dto.js';
import { Public } from './public.decorator.js';
import { requestContext } from './request-context.js';
import { ApiError, ApiSuccess, ApiValidationError } from '../common/api-responses.js';
import { EX_TOKENS, EX_USER } from '../common/api-examples.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @ApiOperation({
    summary: 'Admin login with email + password (REQ-AUTH-001). Returns access + refresh tokens.',
  })
  @ApiSuccess(200, 'Logged in: access token (15 min) and refresh token (7 days)', EX_TOKENS)
  @ApiValidationError()
  @ApiError(
    401,
    'Wrong email or password, or the admin is disabled (same answer for all)',
    'UNAUTHENTICATED',
    'Invalid email or password',
  )
  @Post('login')
  @HttpCode(200)
  login(@Body() dto: LoginDto, @Req() req: Request) {
    return this.auth.login(dto.email, dto.password, requestContext(req));
  }

  @Public()
  @ApiOperation({ summary: 'Get a new access token; the refresh token is rotated (REQ-AUTH-003)' })
  @ApiSuccess(200, 'New token pair; the old refresh token stops working', EX_TOKENS)
  @ApiValidationError()
  @ApiError(
    401,
    'Refresh token unknown, expired, already used, or the session was logged out',
    'UNAUTHENTICATED',
    'Session expired or logged out; please log in again',
  )
  @Post('refresh')
  @HttpCode(200)
  refresh(@Body() dto: RefreshDto) {
    return this.auth.refresh(dto.refreshToken);
  }

  @ApiBearerAuth('user')
  @ApiOperation({ summary: 'Log out: ends this session at once (REQ-AUTH-003)' })
  @ApiSuccess(200, 'Session ended; its access and refresh tokens stop working', { loggedOut: true })
  @ApiError(401, 'Not logged in, or the access token has expired or was revoked', 'UNAUTHENTICATED')
  @Post('logout')
  @HttpCode(200)
  logout(@CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.auth.logout(user.id, user.sessionId, requestContext(req));
  }

  @ApiBearerAuth('user')
  @ApiOperation({ summary: 'The logged-in admin' })
  @ApiSuccess(200, 'The logged-in admin', EX_USER)
  @ApiError(401, 'Not logged in, or the access token has expired or was revoked', 'UNAUTHENTICATED')
  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id);
  }
}
