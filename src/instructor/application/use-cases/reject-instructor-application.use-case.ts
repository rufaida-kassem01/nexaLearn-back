import { Inject, Injectable, ForbiddenException } from '@nestjs/common';

import { AuditAction } from '../../../audit/application/audit-action';
import { AuditEntityType } from '../../../audit/application/audit-entity-type';
import { AuditService } from '../../../audit/audit.service';
import { USER_REPOSITORY } from '../../../auth/domain/repositories/tokens';
import type { UserRepository } from '../../../auth/domain/repositories/user.repository';
import { OutboxPublisher } from '../../../common/events/outbox.publisher';
import { InstructorApplicationRejectedEvent } from '../../domain/events/instructor.events';
import { INSTRUCTOR_APPLICATION_REPOSITORY } from '../../domain/repositories/instructor-application.repository';
import type { InstructorApplicationRepository } from '../../domain/repositories/instructor-application.repository';
import { ROLE_READER } from '../../application/ports/role-reader';
import type { RoleReader } from '../../application/ports/role-reader';
import { TRANSACTION_MANAGER } from '../../application/ports/transaction-manager';
import type { TransactionManager } from '../../application/ports/transaction-manager';

@Injectable()
export class RejectInstructorApplicationUseCase {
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
    rejectionReason: string;
  }): Promise<void> {
    const isAdmin = await this.roleReader.isAdmin(command.reviewedBy);
    if (!isAdmin) {
      throw new ForbiddenException('Only administrators can reject applications');
    }

    const application = await this.apps.findById(command.applicationId);
    if (!application) {
      throw new Error('Application not found');
    }

    const rejected = application.reject(
      command.reviewedBy,
      command.rejectionReason,
    );

    const user = await this.users.findById(rejected.userId);
    if (!user) {
      throw new Error('User not found');
    }

    await this.txManager.execute(async (tx) => {
      await this.apps.save(rejected, tx);

      const event = new InstructorApplicationRejectedEvent({
        applicationId: rejected.id,
        userId: rejected.userId,
        email: user.email,
        username: user.username,
        rejectedAt: rejected.reviewedAt!.toISOString(),
        rejectedBy: command.reviewedBy,
        rejectionReason: command.rejectionReason,
      });

      await this.outboxPublisher.publish(tx, {
        id: event.id,
        eventName: event.eventName,
        payload: event.props,
        occurredAt: event.occurredAt.toISOString(),
      });
    });

    this.audit.record({
      action: AuditAction.INSTRUCTOR_APPLICATION_REJECTED,
      entityType: AuditEntityType.INSTRUCTOR_APPLICATION,
      entityId: rejected.id,
      actorUserId: command.reviewedBy,
      subjectUserId: rejected.userId,
      metadata: { rejectionReason: command.rejectionReason },
    });
  }
}
