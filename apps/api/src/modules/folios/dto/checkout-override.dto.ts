import { IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CheckoutOverrideDto {
  @ApiProperty({ description: 'Reason for overriding the zero-balance checkout requirement' })
  @IsString()
  reason: string;
}
