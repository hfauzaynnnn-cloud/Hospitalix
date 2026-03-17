import { Inject, Injectable } from '@nestjs/common';
import { Queue, JobsOptions } from 'bullmq';

export type HospitalixQueueName =
  | 'channel-sync'
  | 'reservation-ingest'
  | 'night-audit'
  | 'notifications';

export interface EnqueueJobInput<TPayload = unknown> {
  queue: HospitalixQueueName;
  jobName: string;
  propertyId?: string;
  idempotencyKey?: string;
  payload: TPayload;
  options?: JobsOptions;
}

@Injectable()
export class QueueService {
  private queues = new Map<HospitalixQueueName, Queue>();

  constructor(
    @Inject('BULLMQ_CONNECTION')
    private readonly connection: { url: string },
  ) {}

  private getQueue(name: HospitalixQueueName): Queue {
    let queue = this.queues.get(name);
    if (!queue) {
      queue = new Queue(name, { connection: this.connection });
      this.queues.set(name, queue);
    }
    return queue;
  }

  async enqueue<TPayload>(input: EnqueueJobInput<TPayload>) {
    const queue = this.getQueue(input.queue);
    await queue.add(input.jobName, input.payload, {
      jobId: input.idempotencyKey,
      removeOnComplete: 1000,
      removeOnFail: 1000,
      ...input.options,
    });
  }
}

