import { Injectable } from '@nestjs/common';
import { Prisma, InstructorApplicationStatus as PrismaStatus } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  InstructorApplication,
  InstructorApplicationStatus,
} from '../../domain/entities/instructor-application.entity';
import {
  InstructorApplicationRepository,
} from '../../domain/repositories/instructor-application.repository';

function mapStatus(status: InstructorApplicationStatus): PrismaStatus {
  return status as unknown as PrismaStatus;
}

function mapPrismaStatus(status: PrismaStatus): InstructorApplicationStatus {
  return status as unknown as InstructorApplicationStatus;
}

function toDomain(row: any): InstructorApplication {
  return InstructorApplication.hydrate({
    id: row.id,
    userId: row.userId,
    status: mapPrismaStatus(row.status),
    reviewedBy: row.reviewedBy ?? null,
    rejectionReason: row.rejectionReason ?? null,
    submittedAt: row.submittedAt,
    reviewedAt: row.reviewedAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  });
}

@Injectable()
export class PrismaInstructorApplicationRepository
  implements InstructorApplicationRepository
{
  constructor(private readonly prisma: PrismaService) {}

  async create(app: InstructorApplication): Promise<InstructorApplication> {
    const row = await this.prisma.instructorApplication.create({
      data: {
        id: app.id,
        userId: app.userId,
        status: mapStatus(app.status),
        submittedAt: app.submittedAt,
      },
    });
    return toDomain(row);
  }

  async findById(id: string): Promise<InstructorApplication | null> {
    const row = await this.prisma.instructorApplication.findUnique({
      where: { id },
    });
    return row ? toDomain(row) : null;
  }

  async findByUserId(userId: string): Promise<InstructorApplication | null> {
    const row = await this.prisma.instructorApplication.findFirst({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
    return row ? toDomain(row) : null;
  }

  async findByStatus(
    status: string,
    cursor?: string,
    limit = 20,
  ): Promise<InstructorApplication[]> {
    const rows = await this.prisma.instructorApplication.findMany({
      where: { status: status as PrismaStatus },
      take: limit + 1,
      ...(cursor
        ? { cursor: { id: cursor }, skip: 1 }
        : {}),
      orderBy: { submittedAt: 'desc' },
    });
    return rows.map(toDomain);
  }

  async save(
    app: InstructorApplication,
    tx?: Prisma.TransactionClient,
  ): Promise<InstructorApplication> {
    const db = tx ?? this.prisma;
    const row = await db.instructorApplication.update({
      where: { id: app.id },
      data: {
        status: mapStatus(app.status),
        reviewedBy: app.reviewedBy,
        rejectionReason: app.rejectionReason,
        reviewedAt: app.reviewedAt,
      },
    });
    return toDomain(row);
  }
}
