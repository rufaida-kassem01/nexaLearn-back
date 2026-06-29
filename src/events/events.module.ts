import { Global, Module } from '@nestjs/common';
import { EventRegistry } from '../common/events/event-registry';
import { OutboxPublisher } from '../common/events/outbox.publisher';
import { InProcessDomainEventDispatcher } from './in-process-domain-event-dispatcher';
import { OutboxProcessorService } from './outbox-processor.service';
import { OutboxMetricsService } from '../common/events/outbox-metrics.service';

@Global()
@Module({
  providers: [
    EventRegistry,
    OutboxPublisher,
    InProcessDomainEventDispatcher,
    OutboxProcessorService,
    OutboxMetricsService,
  ],
  exports: [
    EventRegistry,
    OutboxPublisher,
    InProcessDomainEventDispatcher,
    OutboxMetricsService,
    OutboxProcessorService,
  ],
})
export class EventsModule {}

