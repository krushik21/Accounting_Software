import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC = 'isPublic';
/** Marks a route that needs no login (health checks, login, refresh). Everything else requires an admin token. */
export const Public = () => SetMetadata(IS_PUBLIC, true);
