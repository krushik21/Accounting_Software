import { HttpStatus, Injectable } from '@nestjs/common';
import { afterWrongPassword, lockMinutesLeft } from './lockout.js';
import { AuditAction, AuditService } from '../audit/audit.service.js';
import { AppError, ErrorCode } from '../common/error-codes.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PasswordService } from './password.service.js';
import { TokenService } from './token.service.js';

export interface RequestContext {
  correlationId?: string;
  ipAddress?: string;
}

export interface PublicUser {
  id: string;
  email: string;
  fullName: string;
  role: string;
  isActive: boolean;
  createdAt: Date;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  user: PublicUser;
}

const INVALID_LOGIN = 'Invalid email or password';

export function toPublicUser(u: PublicUser & Record<string, unknown>): PublicUser {
  return {
    id: u.id,
    email: u.email,
    fullName: u.fullName,
    role: u.role,
    isActive: u.isActive,
    createdAt: u.createdAt,
  };
}

/** Login, token refresh and logout (REQ-AUTH-001, REQ-AUTH-003, ADR-009). */
@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
  ) {}

  async login(emailInput: string, password: string, ctx: RequestContext): Promise<TokenPair> {
    const email = emailInput.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });
    const minutesLeft = lockMinutesLeft(user?.lockedUntil ?? null, new Date());
    if (user && minutesLeft > 0) {
      this.audit.record({
        action: AuditAction.LOGIN_FAILED,
        targetUserId: user.id,
        email,
        correlationId: ctx.correlationId,
        ipAddress: ctx.ipAddress,
        details: { reason: 'locked' },
      });
      throw new AppError(
        ErrorCode.ACCOUNT_LOCKED,
        `Too many wrong passwords. Try again in ${minutesLeft} minute${minutesLeft === 1 ? '' : 's'}, or ask another admin to unlock this account.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const ok = await this.passwords.verify(user?.passwordHash ?? null, password);
    if (user && user.isActive && !ok) {
      const next = afterWrongPassword(user.failedLoginCount, new Date());
      await this.prisma.user.update({ where: { id: user.id }, data: next });
      if (next.lockedUntil) {
        this.audit.record({
          action: AuditAction.LOGIN_LOCKED,
          targetUserId: user.id,
          email,
          correlationId: ctx.correlationId,
          ipAddress: ctx.ipAddress,
        });
      }
    }
    if (!user || !ok || !user.isActive) {
      this.audit.record({
        action: AuditAction.LOGIN_FAILED,
        targetUserId: user?.id ?? null,
        email,
        correlationId: ctx.correlationId,
        ipAddress: ctx.ipAddress,
        details: { reason: !user ? 'unknown_email' : !ok ? 'wrong_password' : 'user_disabled' },
      });
      // Same message for every case, so the response does not reveal which emails exist.
      throw new AppError(ErrorCode.UNAUTHENTICATED, INVALID_LOGIN, HttpStatus.UNAUTHORIZED);
    }

    if (user.failedLoginCount > 0 || user.lockedUntil) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { failedLoginCount: 0, lockedUntil: null },
      });
    }
    const refreshToken = this.tokens.newRefreshToken();
    const session = await this.prisma.refreshSession.create({
      data: {
        userId: user.id,
        tokenHash: this.tokens.hashRefreshToken(refreshToken),
        expiresAt: new Date(Date.now() + this.tokens.refreshTtlMs),
      },
    });
    this.audit.record({
      action: AuditAction.LOGIN_SUCCEEDED,
      actorUserId: user.id,
      targetUserId: user.id,
      email,
      correlationId: ctx.correlationId,
      ipAddress: ctx.ipAddress,
    });
    return this.pair(user, session.id, refreshToken);
  }

  /** Rotates the refresh token: the old one stops working the moment a new one is issued. */
  async refresh(refreshToken: string): Promise<TokenPair> {
    const oldHash = this.tokens.hashRefreshToken(refreshToken);
    const session = await this.prisma.refreshSession.findUnique({
      where: { tokenHash: oldHash },
      include: { user: true },
    });
    const now = new Date();
    if (!session || session.revokedAt || session.expiresAt <= now || !session.user.isActive) {
      throw new AppError(
        ErrorCode.UNAUTHENTICATED,
        'Session expired or logged out; please log in again',
        HttpStatus.UNAUTHORIZED,
      );
    }
    const next = this.tokens.newRefreshToken();
    // Conditional update: if two refreshes race with the same token, only one wins.
    const updated = await this.prisma.refreshSession.updateMany({
      where: { id: session.id, tokenHash: oldHash, revokedAt: null },
      data: { tokenHash: this.tokens.hashRefreshToken(next), lastUsedAt: now },
    });
    if (updated.count !== 1) {
      throw new AppError(
        ErrorCode.UNAUTHENTICATED,
        'Session expired or logged out; please log in again',
        HttpStatus.UNAUTHORIZED,
      );
    }
    return this.pair(session.user, session.id, next);
  }

  async logout(
    userId: string,
    sessionId: string,
    ctx: RequestContext,
  ): Promise<{ loggedOut: true }> {
    await this.prisma.refreshSession.updateMany({
      where: { id: sessionId, userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    this.audit.record({
      action: AuditAction.LOGOUT,
      actorUserId: userId,
      targetUserId: userId,
      correlationId: ctx.correlationId,
      ipAddress: ctx.ipAddress,
    });
    return { loggedOut: true };
  }

  async me(userId: string): Promise<PublicUser> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    return toPublicUser(user);
  }

  private async pair(
    user: {
      id: string;
      email: string;
      fullName: string;
      role: string;
      isActive: boolean;
      createdAt: Date;
    },
    sessionId: string,
    refreshToken: string,
  ): Promise<TokenPair> {
    const accessToken = await this.tokens.signAccess({
      sub: user.id,
      sid: sessionId,
      role: user.role as never,
    });
    return {
      accessToken,
      refreshToken,
      tokenType: 'Bearer',
      expiresIn: this.tokens.accessTtlSeconds,
      user: toPublicUser(user),
    };
  }
}
