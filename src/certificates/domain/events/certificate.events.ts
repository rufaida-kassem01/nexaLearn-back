import { randomUUID } from 'node:crypto';

type BaseEventProps = {
  eventName: string;
  entityId?: string;
};

/**
 * Local base event for the Certificate context, mirroring the per-context
 * pattern used by progress/review events (id + occurredAt assigned here,
 * eventName declared by the subclass). The whole instance is handed to
 * OutboxPublisher, which serializes `props` into the outbox payload.
 */
abstract class BaseCertificateEvent {
  id: string;
  occurredAt: Date;
  abstract eventName: string;
  entityId?: string;

  protected constructor(props: BaseEventProps) {
    this.id = randomUUID();
    this.occurredAt = new Date();
    this.entityId = props.entityId;
  }
}

export class CertificateIssuedEvent extends BaseCertificateEvent {
  eventName = 'certificate.issued';

  constructor(
    public readonly props: {
      certificateId: string;
      userId: string;
      courseId: string;
      verificationCode: string;
      studentName: string;
      courseName: string;
      verificationUrl: string;
      issuedAt: string;
    },
  ) {
    super({ eventName: 'certificate.issued', entityId: props.certificateId });
  }
}

export class CertificateVerifiedEvent extends BaseCertificateEvent {
  eventName = 'certificate.verified';

  constructor(
    public readonly props: {
      verificationCode: string;
      verifiedAt: string;
      verifiedByIp: string | null;
    },
  ) {
    super({ eventName: 'certificate.verified', entityId: props.verificationCode });
  }
}
