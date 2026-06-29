import { EnrollmentEntity } from '../../domain/entities/enrollment.entity';

export class EnrollmentResponseDto {
  id!: string;
  userId!: string;
  courseId!: string;
  status!: string;
  activatedAt!: string | null;
  cancelledAt!: string | null;
  refundedAt!: string | null;
  createdAt!: string;
  updatedAt!: string;

  static fromEntity(entity: EnrollmentEntity): EnrollmentResponseDto {
    const dto = new EnrollmentResponseDto();
    dto.id = entity.id;
    dto.userId = entity.userId;
    dto.courseId = entity.courseId.toString();
    dto.status = entity.status;
    dto.activatedAt = entity.activatedAt?.toISOString() ?? null;
    dto.cancelledAt = entity.cancelledAt?.toISOString() ?? null;
    dto.refundedAt = entity.refundedAt?.toISOString() ?? null;
    dto.createdAt = entity.createdAt.toISOString();
    dto.updatedAt = entity.updatedAt.toISOString();
    return dto;
  }
}
