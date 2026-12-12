import { EventEmitter } from "events";
import { FestivalEvent } from "../db/store";

export interface PublishInput<TPayload = Record<string, unknown>> {
  eventId?: string;
  type: string;
  occurredAt?: string;
  festivalId?: string;
  schemaVersion?: number;
  simulated?: boolean;
  payload: TPayload;
}

export class SharedEventBus extends EventEmitter {
  private readonly defaultFestivalId: string;

  constructor(defaultFestivalId: string) {
    super();
    this.defaultFestivalId = defaultFestivalId;
  }

  public publish<TPayload = Record<string, unknown>>(
    input: PublishInput<TPayload>
  ): FestivalEvent<TPayload> {
    const event: FestivalEvent<TPayload> = {
      eventId:
        input.eventId ||
        `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      type: input.type,
      occurredAt: input.occurredAt || new Date().toISOString(),
      festivalId: input.festivalId || this.defaultFestivalId,
      schemaVersion: input.schemaVersion ?? 1,
      simulated: input.simulated ?? true,
      payload: input.payload,
    };

    this.emit("festival.event", event);
    this.emit(event.type, event);
    return event;
  }
}
