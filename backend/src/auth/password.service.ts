import { Injectable } from '@nestjs/common';
import argon2 from 'argon2';

/** Argon2id password hashing. Plain passwords are never stored or logged. */
@Injectable()
export class PasswordService {
  // Verified against when the email is unknown, so response time does not reveal which emails exist.
  private dummyHash: Promise<string> | undefined;

  hash(password: string): Promise<string> {
    return argon2.hash(password, { type: argon2.argon2id });
  }

  async verify(hash: string | null, password: string): Promise<boolean> {
    if (!hash) {
      this.dummyHash ??= this.hash('timing-equaliser-not-a-password');
      await argon2.verify(await this.dummyHash, password).catch(() => false);
      return false;
    }
    return argon2.verify(hash, password).catch(() => false);
  }
}
