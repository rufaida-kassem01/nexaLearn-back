import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';

import { AuditAction } from '../../../audit/application/audit-action';
import { AuditEntityType } from '../../../audit/application/audit-entity-type';
import { AuditService } from '../../../audit/audit.service';
import { USER_REPOSITORY } from '../../../auth/domain/repositories/tokens';
import type { UserRepository } from '../../../auth/domain/repositories/user.repository';
import { OutboxPublisher } from '../../../common/events/outbox.publisher';
import { InstructorApplication } from '../../domain/entities/instructor-application.entity';
import { InstructorApplicationSubmittedEvent } from '../../domain/events/instructor.events';
import {
  InstructorApplicationAlreadyExistsException,
  UserAlreadyInstructorException,
} from '../../domain/exceptions/instructor.exceptions';
import { INSTRUCTOR_APPLICATION_REPOSITORY } from '../../domain/repositories/instructor-application.repository';
import type { InstructorApplicationRepository } from '../../domain/repositories/instructor-application.repository';
import { ROLE_READER } from '../../application/ports/role-reader';
import type { RoleReader } from '../../application/ports/role-reader';
import { TRANSACTION_MANAGER } from '../../application/ports/transaction-manager';
import type { TransactionManager } from '../../application/ports/transaction-manager';

@Injectable()
export class SubmitInstructorApplicationUseCase {
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(INSTRUCTOR_APPLICATION_REPOSITORY)
    private readonly apps: InstructorApplicationRepository,
    @Inject(ROLE_READER)
    private readonly roleReader: RoleReader,
    @Inject(TRANSACTION_MANAGER)
    private readonly txManager: TransactionManager,
    private readonly outboxPublisher: OutboxPublisher,
    private readonly audit: AuditService,
  ) {}

  async execute(command: {
    userId: string;
  }): Promise<{ applicationId: string }> {
    const user = await this.users.findById(command.userId);
    if (!user) {
      throw new Error('User not found');
    }

    const existing = await this.apps.findByUserId(command.userId);
    if (existing && existing.status === 'PENDING') {
      throw new InstructorApplicationAlreadyExistsException(command.userId);
    }

    const isAlreadyInstructor = await this.roleReader.hasRole(
      command.userId,
      'INSTRUCTOR',
    );
    if (isAlreadyInstructor) {
      throw new UserAlreadyInstructorException(command.userId);
    }

    const application = InstructorApplication.create({
      id: randomUUID(),
      userId: command.userId,
    });

    const saved = await this.apps.create(application);

    const event = new InstructorApplicationSubmittedEvent({
      applicationId: saved.id,
      userId: saved.userId,
      email: user.email,
      username: user.username,
      submittedAt: saved.submittedAt.toISOString(),
    });

    await this.txManager.execute(async (tx) => {
      await this.outboxPublisher.publish(tx, {
        id: event.id,
        eventName: event.eventName,
        payload: event.props,
        occurredAt: event.occurredAt.toISOString(),
      });
    });

    this.audit.record({
      action: AuditAction.INSTRUCTOR_APPLICATION_SUBMITTED,
      entityType: AuditEntityType.INSTRUCTOR_APPLICATION,
      entityId: saved.id,
      actorUserId: command.userId,
      subjectUserId: command.userId,
      metadata: { email: user.email },
    });

    return { applicationId: saved.id };
  }
}
