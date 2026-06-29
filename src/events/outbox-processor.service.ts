import { Injectable } from '@nestjs/common';
import { OutboxDispatcherService } from '../common/events/outbox-dispatcher.service';

@Injectable()
export class OutboxProcessorService extends OutboxDispatcherService {}

