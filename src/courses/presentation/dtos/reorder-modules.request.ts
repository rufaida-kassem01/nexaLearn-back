import { ApiProperty } from '@nestjs/swagger';
import { ArrayMinSize, IsArray, IsString } from 'class-validator';

export class ReorderModulesRequestDto {
  @ApiProperty({
    example: ['220', '221', '222'],
    description: 'Full ordered list of module ids for the course.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @IsString({ each: true })
  moduleIdsInOrder: string[];
}
