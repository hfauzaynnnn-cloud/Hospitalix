import { IsNumber, IsString } from 'class-validator';

export class CreatePaymentDto {
  @IsString()
  folioId!: string;

  @IsString()
  paymentMethodId!: string;

  @IsNumber()
  amount!: number;

  @IsString()
  currency!: string;

  @IsString()
  reference!: string;
}

