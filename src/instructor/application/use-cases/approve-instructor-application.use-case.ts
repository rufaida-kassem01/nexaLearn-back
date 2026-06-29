import { Inject, Injectable, ForbiddenException } from '@nestjs/common';

import { AuditAction } from '../../../audit/application/audit-action';
import { AuditEntityType } from '../../../audit/application/audit-entity-type';
import { AuditService } from '../../../audit/audit.service';
import { USER_REPOSITORY } from '../../../auth/domain/repositories/tokens';
import type { UserRepository } from '../../../auth/domain/repositories/user.repository';
import { OutboxPublisher } from '../../../common/events/outbox.publisher';
import { InstructorApplicationApprovedEvent } from '../../domain/events/instructor.events';
import { INSTRUCTOR_APPLICATION_REPOSITORY } from '../../domain/repositories/instructor-application.repository';
import type { InstructorApplicationRepository } from '../../domain/repositories/instructor-application.repository';
import { ROLE_READER } from '../../application/ports/role-reader';
import type { RoleReader } from '../../application/ports/role-reader';
import { TRANSACTION_MANAGER } from '../../application/ports/transaction-manager';
import type { TransactionManager } from '../../application/ports/transaction-manager';

@Injectable()
export class ApproveInstructorApplicationUseCase {
  constructor(
    @Inject(INSTRUCTOR_APPLICATION_REPOSITORY)
    private readonly apps: InstructorApplicationRepository,
    @Inject(ROLE_READER)
    private readonly roleReader: RoleReader,
    @Inject(USER_REPOSITORY)
    private readonly users: UserRepository,
    @Inject(TRANSACTION_MANAGER)
    private readonly txManager: TransactionManager,
    private readonly outboxPublisher: OutboxPublisher,
    private readonly audit: AuditService,
  ) {}

  async execute(command: {
    applicationId: string;
    reviewedBy: string;
  }): Promise<void> {
    const isAdmin = await this.roleReader.isAdmin(command.reviewedBy);
    if (!isAdmin) {
      throw new ForbiddenException('Only administrators can approve applications');
    }

    const application = await this.apps.findById(command.applicationId);
    if (!application) {
      throw new Error('Application not found');
    }

    const approved = application.approve(command.reviewedBy);

    const user = await this.users.findById(approved.userId);
    if (!user) {
      throw new Error('User not found');
    }

    await this.txManager.execute(async (tx) => {
      await this.apps.save(approved, tx);

      const instructorRole = await tx.role.findUnique({
        where: { name: 'INSTRUCTOR' },
      });
      if (!instructorRole) throw new Error('INSTRUCTOR role not found');
      await tx.userRole.create({
        data: {
          userId: approved.userId,
          roleId: instructorRole.id,
        },
      });

      await tx.instructorProfile.upsert({
        where: { userId: approved.userId },
        create: {
          userId: approved.userId,
          displayName: user.username,
          isPublic: true,
        },
        update: {},
      });

      const event = new InstructorApplicationApprovedEvent({
        applicationId: approved.id,
        userId: approved.userId,
        email: user.email,
        username: user.username,
        approvedAt: approved.reviewedAt!.toISOString(),
        approvedBy: command.reviewedBy,
      });

      await this.outboxPublisher.publish(tx, {
        id: event.id,
        eventName: event.eventName,
        payload: event.props,
        occurredAt: event.occurredAt.toISOString(),
      });
    });

    this.audit.record({
      action: AuditAction.INSTRUCTOR_APPLICATION_APPROVED,
      entityType: AuditEntityType.INSTRUCTOR_APPLICATION,
      entityId: approved.id,
      actorUserId: command.reviewedBy,
      subjectUserId: approved.userId,
      metadata: {},
    });

    this.audit.record({
      action: AuditAction.USER_ROLE_ASSIGNED,
      entityType: AuditEntityType.ROLE,
      actorUserId: command.reviewedBy,
      subjectUserId: approved.userId,
      metadata: { role: 'INSTRUCTOR' },
    });
  }
}
