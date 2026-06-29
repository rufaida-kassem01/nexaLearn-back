import { Injectable } from '@nestjs/common';
import {
  Enrollment as PrismaEnrollment,
  EnrollmentStatus as PrismaEnrollmentStatus,
} from '@prisma/client';
import { PrismaService } from '../../../../prisma/prisma.service';
import { EnrollmentEntity } from '../../../domain/entities/enrollment.entity';
import { EnrollmentStatus } from '../../../domain/enrollment-status';
import {
  CreateEnrollmentData,
  EnrollmentRepository,
} from '../../../domain/repositories/enrollment.repository';

@Injectable()
export class PrismaEnrollmentRepository extends EnrollmentRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async create(data: CreateEnrollmentData): Promise<EnrollmentEntity> {
    const row = await this.prisma.enrollment.create({
      data: {
        id: data.id,
        userId: data.userId,
        courseId: data.courseId,
        status: data.status as unknown as PrismaEnrollmentStatus,
      },
    });
    return this.toEntity(row);
  }

  async findById(id: string): Promise<EnrollmentEntity | null> {
    const row = await this.prisma.enrollment.findUnique({ where: { id } });
    return row ? this.toEntity(row) : null;
  }

  async findByUserAndCourse(
    userId: string,
    courseId: bigint,
  ): Promise<EnrollmentEntity | null> {
    const row = await this.prisma.enrollment.findUnique({
      where: {
        userId_courseId: { userId, courseId },
      },
    });
    return row ? this.toEntity(row) : null;
  }

  async save(enrollment: EnrollmentEntity): Promise<EnrollmentEntity> {
    const row = await this.prisma.enrollment.update({
      where: { id: enrollment.id },
      data: {
        status: enrollment.status as unknown as PrismaEnrollmentStatus,
        activatedAt: enrollment.activatedAt,
      },
    });
    return this.toEntity(row);
  }

  async exists(userId: string, courseId: bigint): Promise<boolean> {
    const count = await this.prisma.enrollment.count({
      where: { userId, courseId },
    });
    return count > 0;
  }

  async findActiveByUser(userId: string, courseId: bigint): Promise<boolean> {
    const count = await this.prisma.enrollment.count({
      where: {
        userId,
        courseId,
        status: PrismaEnrollmentStatus.ACTIVE,
      },
    });
    return count > 0;
  }

  async findAllByUser(userId: string): Promise<EnrollmentEntity[]> {
    const rows = await this.prisma.enrollment.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((row) => this.toEntity(row));
  }

  private toEntity(record: PrismaEnrollment): EnrollmentEntity {
    return new EnrollmentEntity({
      id: record.id,
      userId: record.userId,
      courseId: BigInt(record.courseId),
      status: record.status as unknown as EnrollmentStatus,
      activatedAt: record.activatedAt,
      cancelledAt: null,
      refundedAt: null,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    });
  }
}
