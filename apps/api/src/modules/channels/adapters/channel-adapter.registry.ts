import { Injectable, Logger } from '@nestjs/common';
import { ChannelAdapter } from '../interfaces/channel-adapter.interface';
import { BookingComAdapter } from './booking-com.adapter';
import { ExpediaAdapter } from './expedia.adapter';
import { AgodaAdapter } from './agoda.adapter';
import { AirbnbAdapter } from './airbnb.adapter';
import { FakeAdapter } from './fake.adapter';

/**
 * Registry that resolves the correct ChannelAdapter implementation
 * by channel code. Future OTA adapters (Expedia, Agoda, Airbnb)
 * register themselves here.
 */
@Injectable()
export class ChannelAdapterRegistry {
  private readonly logger = new Logger(ChannelAdapterRegistry.name);
  private readonly adapters = new Map<string, ChannelAdapter>();

  constructor(
    private readonly bookingComAdapter: BookingComAdapter,
    private readonly expediaAdapter: ExpediaAdapter,
    private readonly agodaAdapter: AgodaAdapter,
    private readonly airbnbAdapter: AirbnbAdapter,
    private readonly fakeAdapter: FakeAdapter,
  ) {
    this.register(bookingComAdapter);
    this.register(expediaAdapter);
    this.register(agodaAdapter);
    this.register(airbnbAdapter);
    this.register(fakeAdapter);
  }

  register(adapter: ChannelAdapter): void {
    this.adapters.set(adapter.channelCode, adapter);
    this.logger.log(`Registered channel adapter: ${adapter.channelCode}`);
  }

  resolve(channelCode: string): ChannelAdapter | null {
    return this.adapters.get(channelCode) ?? null;
  }

  has(channelCode: string): boolean {
    return this.adapters.has(channelCode);
  }

  listRegistered(): string[] {
    return Array.from(this.adapters.keys());
  }
}
