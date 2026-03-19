import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import {
  AriDebounceService,
  DEFAULT_ARI_FUTURE_DAYS,
} from '../jobs/ari-debounce.service';
import { ChannelSyncTriggerService } from '../jobs/channel-sync-trigger.service';

describe('AriDebounceService', () => {
  let service: AriDebounceService;
  let triggerService: jest.Mocked<ChannelSyncTriggerService>;

  beforeEach(async () => {
    jest.useFakeTimers();

    triggerService = {
      onAriDataChanged: jest.fn().mockResolvedValue(['job-id-1']),
    } as any;

    const configService = {
      get: jest.fn((key: string, defaultValue: string) => {
        if (key === 'CHANNEL_DEBOUNCE_MS') return '2000';
        if (key === 'CHANNEL_ARI_FUTURE_DAYS')
          return String(DEFAULT_ARI_FUTURE_DAYS);
        return defaultValue;
      }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AriDebounceService,
        { provide: ChannelSyncTriggerService, useValue: triggerService },
        { provide: ConfigService, useValue: configService },
      ],
    }).compile();

    service = module.get<AriDebounceService>(AriDebounceService);
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('should trigger one flush after the debounce window', () => {
    service.scheduleAriPush('prop-1', 'rate_change', '2026-03-20', '2026-03-25');

    expect(service.pendingCount).toBe(1);
    expect(triggerService.onAriDataChanged).not.toHaveBeenCalled();

    jest.advanceTimersByTime(2000);

    expect(triggerService.onAriDataChanged).toHaveBeenCalledTimes(1);
    expect(triggerService.onAriDataChanged).toHaveBeenCalledWith({
      propertyId: 'prop-1',
      trigger: 'rate_change',
      startDate: '2026-03-20',
      endDate: '2026-03-25',
    });
    expect(service.pendingCount).toBe(0);
  });

  it('should coalesce rapid consecutive calls into one flush', () => {
    service.scheduleAriPush('prop-1', 'rate_change', '2026-03-20', '2026-03-23');
    jest.advanceTimersByTime(1000); // Wait half the window

    // Second call for the same property
    service.scheduleAriPush('prop-1', 'restriction_change', '2026-03-22', '2026-03-26');

    // Advance past original timer, but not past the new one
    jest.advanceTimersByTime(1001);
    expect(triggerService.onAriDataChanged).not.toHaveBeenCalled();

    // Advance past the new timer
    jest.advanceTimersByTime(1000);

    expect(triggerService.onAriDataChanged).toHaveBeenCalledTimes(1);
    expect(triggerService.onAriDataChanged).toHaveBeenCalledWith({
      propertyId: 'prop-1',
      trigger: 'rate_change', // keeps the original trigger type
      startDate: '2026-03-20', // min start date
      endDate: '2026-03-26',   // max end date
    });
  });

  it('should reset the timer on subsequent calls (timer-reset test)', () => {
    // 1. First call schedules a flush
    service.scheduleAriPush('prop-timer', 'rate_change', '2026-04-01', '2026-04-01');
    expect(triggerService.onAriDataChanged).not.toHaveBeenCalled();

    // 2. Wait almost the full debounce window
    jest.advanceTimersByTime(1900);

    // 3. Second call arrives before the window expires
    service.scheduleAriPush('prop-timer', 'availability_change', '2026-04-01', '2026-04-02');

    // 4. Advance past the ORIGINAL 2000ms window (1900 + 200 = 2100)
    jest.advanceTimersByTime(200);

    // The flush should NOT happen yet, because the timer was reset at 1900!
    expect(triggerService.onAriDataChanged).not.toHaveBeenCalled();

    // 5. Advance past the NEW window (1800ms more makes it 2000ms after the second call)
    jest.advanceTimersByTime(1800);

    // 6. Only one flush occurs after the final delay
    expect(triggerService.onAriDataChanged).toHaveBeenCalledTimes(1);
    expect(triggerService.onAriDataChanged).toHaveBeenCalledWith({
      propertyId: 'prop-timer',
      trigger: 'rate_change', // Uses first trigger
      startDate: '2026-04-01',
      endDate: '2026-04-02',  // Merged endDate
    });
  });

  it('should not merge changes for different properties', () => {
    service.scheduleAriPush('prop-1', 'rate_change', '2026-03-20', '2026-03-20');
    service.scheduleAriPush('prop-2', 'restriction_change', '2026-03-25', '2026-03-25');

    expect(service.pendingCount).toBe(2);

    jest.advanceTimersByTime(2000);

    expect(triggerService.onAriDataChanged).toHaveBeenCalledTimes(2);

    expect(triggerService.onAriDataChanged).toHaveBeenCalledWith({
      propertyId: 'prop-1',
      trigger: 'rate_change',
      startDate: '2026-03-20',
      endDate: '2026-03-20',
    });

    expect(triggerService.onAriDataChanged).toHaveBeenCalledWith({
      propertyId: 'prop-2',
      trigger: 'restriction_change',
      startDate: '2026-03-25',
      endDate: '2026-03-25',
    });
  });

  it('handles gracefully when no active channels are returned', async () => {
    // Simulate TriggerService returning empty array (no jobs)
    triggerService.onAriDataChanged.mockResolvedValueOnce([]);

    service.scheduleAriPush('prop-1', 'rate_change', '2026-03-20', '2026-03-20');
    jest.advanceTimersByTime(2000);

    // Awaits are already handled inside flush via void promise, use setImmediate to flush macro-task queue
    await new Promise(jest.requireActual('timers').setImmediate);

    expect(triggerService.onAriDataChanged).toHaveBeenCalledTimes(1);
    expect(service.pendingCount).toBe(0);
  });

  it('should clear pending timers on module destroy', () => {
    service.scheduleAriPush('prop-1', 'rate_change', '2026-03-20', '2026-03-20');
    expect(service.pendingCount).toBe(1);

    service.onModuleDestroy();
    expect(service.pendingCount).toBe(0);

    jest.advanceTimersByTime(2000);
    expect(triggerService.onAriDataChanged).not.toHaveBeenCalled(); // the timer was cleared
  });
});
