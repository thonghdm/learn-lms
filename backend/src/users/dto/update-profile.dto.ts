import { PickType } from '@nestjs/swagger';
import { UpdateUserDto } from './update-user.dto';

export class UpdateProfileDto extends PickType(UpdateUserDto, [
  'firstName',
  'lastName',
  'phone',
  'mbtiType',
] as const) {}
