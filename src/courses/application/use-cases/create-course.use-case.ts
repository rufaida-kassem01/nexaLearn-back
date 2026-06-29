import { Inject, Injectable } from '@nestjs/common';
import {
  CategoryNotFoundException,
  InstructorNotFoundException,
} from '../../domain/exceptions/course.exceptions';
import { CourseRepository } from '../../domain/repositories/course.repository';
import { COURSE_REPOSITORY } from '../../domain/repositories/tokens';
import { CourseResponseDto } from '../dtos/course-response.dto';
import { CreateCourseDto } from '../dtos/create-course.dto';
import {
  COURSE_EXTERNAL_REFERENCES_VALIDATOR,
} from '../services/course-external-references.validator';
import type { CourseExternalReferencesValidator } from '../services/course-external-references.validator';

@Injectable()
export class CreateCourseUseCase {
  constructor(
    @Inject(COURSE_REPOSITORY)
    private readonly courseRepository: CourseRepository,
    @Inject(COURSE_EXTERNAL_REFERENCES_VALIDATOR)
    private readonly referencesValidator: CourseExternalReferencesValidator,
  ) {}

  async execute(dto: CreateCourseDto): Promise<CourseResponseDto> {
    const instructorExists = await this.referencesValidator.instructorExists(
      dto.instructorId,
    );
    if (!instructorExists) {
      throw new InstructorNotFoundException(dto.instructorId);
    }
    if (dto.categoryId) {
      const categoryExists = await this.referencesValidator.categoryExists(
        dto.categoryId,
      );
      if (!categoryExists) {
        throw new CategoryNotFoundException(dto.categoryId);
      }
    }

    const course = await this.courseRepository.create({
      instructorId: dto.instructorId,
      categoryId: dto.categoryId ?? null,
      title: dto.title,
      subtitle: dto.subtitle ?? null,
      description: dto.description ?? null,
      language: dto.language ?? 'en',
      level: dto.level,
      thumbnailUrl: dto.thumbnailUrl ?? null,
      previewVideoUrl: dto.previewVideoUrl ?? null,
      isFree: dto.isFree ?? false,
      basePrice: dto.basePrice ?? 0,
    });

    return CourseResponseDto.fromEntity(course);
  }
}
