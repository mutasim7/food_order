import { UserRole, UserState } from '../entities/user.entity';

export interface JwtPayload {
  sub: number;
  email: string;
  role: UserRole;
  state: UserState;
}