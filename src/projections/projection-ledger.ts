import { Prisma } from '@prisma/client';

export async function tryBeginProjectionEvent(input: {
  tx: Prisma.TransactionClient;
  eventId: string;
  handlerName: string;
}): Promise<boolean> {
  try {
    await input.tx.projectionEventLedger.create({
      data: { eventId: input.eventId, handlerName: input.handlerName },
    });
    return true;
  } catch {
    return false;
  }
}

