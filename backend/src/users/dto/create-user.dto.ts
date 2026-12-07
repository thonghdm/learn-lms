import { IsDefined, IsString, MaxLength, MinLength } from 'class-validator';
import { UpdateUserDto } from './update-user.dto';
import { OmitType } from '@nestjs/swagger';
export class CreateUserDto extends OmitType(UpdateUserDto, [
  'username',
  'password',
] as const) {
  @IsDefined()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  declare username: string;
  @IsDefined()
  @IsString()
  @MinLength(8)
  @MaxLength(72)
  declare password: string;
}
