import { IsEnum } from 'class-validator';
import { UserState } from '../entities/user.entity';

export class UpdateUserStateDto {
  @IsEnum(UserState)
  state!: UserState;
}