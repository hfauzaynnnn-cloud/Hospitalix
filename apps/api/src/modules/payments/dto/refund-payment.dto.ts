import { IsNumber } from 'class-validator';

export class RefundPaymentDto {
  @IsNumber()
  amount!: number;
}

