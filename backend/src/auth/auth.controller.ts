import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { AuthService } from './auth.service.js';
import { CurrentUser, type AuthUser } from './auth-user.js';
import { LoginDto, RefreshDto } from './dto/auth.dto.js';
import { Public } from './public.decorator.js';
import { requestContext } from './request-context.js';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @ApiOperation({
    summary: 'Admin login with email + password (REQ-AUTH-001). Returns access + refresh tokens.',
  })
  @Post('login')
  @HttpCode(200)
  login(@Body() dto: LoginDto, @Req() req: Request) {
    return this.auth.login(dto.email, dto.password, requestContext(req));
  }

  @Public()
  @ApiOperation({ summary: 'Get a new access token; the refresh token is rotated (REQ-AUTH-003)' })
  @Post('refresh')
  @HttpCode(200)
  refresh(@Body() dto: RefreshDto) {
    return this.auth.refresh(dto.refreshToken);
  }

  @ApiBearerAuth('user')
  @ApiOperation({ summary: 'Log out: ends this session at once (REQ-AUTH-003)' })
  @Post('logout')
  @HttpCode(200)
  logout(@CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.auth.logout(user.id, user.sessionId, requestContext(req));
  }

  @ApiBearerAuth('user')
  @ApiOperation({ summary: 'The logged-in admin' })
  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id);
  }
}
