/* 
The DTO is a contract for incoming request data.

The decorators validate the request before the controller or service processes it.

The global validation configuration will also reject unexpected fields.
*/
import {
  IsEmail,
  IsNotEmpty,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class LoginDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(12)
  @MaxLength(128)
  password!: string;
}