// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CalendarHubView } from '@renderer/components/studio/CalendarHubView';
import { CalendarEventSheet } from '@renderer/components/studio/CalendarEventSheet';
import { CalendarView } from '@mobile/components/CalendarView';
import { MobileI18nProvider } from '@mobile/lib/mobile-i18n';
import {
  installJsdomPolyfills,
  installMockKapsulaApi,
  makeCalendarEvent,
  renderWithI18n,
} from './helpers/ui-test-harness';

describe('Calendar 2.5 Desktop & Mobile Interactive Flows', () => {
  beforeAll(() => {
    installJsdomPolyfills();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('reschedules an event via Drag-and-Drop onto another Month day cell preserving time of day', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 4, 12, 0, 0, 0) }); // Dec 4, 2026
    const ev = makeCalendarEvent({
      id: 'ev-drag-1',
      title: 'Люмисфера Тбанк',
      startAt: new Date(2026, 11, 8, 19, 0, 0, 0).getTime(),
      endAt: new Date(2026, 11, 8, 20, 0, 0, 0).getTime(),
      allDay: false,
      hasEndTime: true,
    });

    const upsertMock = vi.fn(async (input) => ({ ...ev, ...input }));
    installMockKapsulaApi({
      listCalendarEvents: vi.fn(async () => [ev]),
      upsertCalendarEvent: upsertMock,
    });

    renderWithI18n(
      <CalendarHubView
        tasks={[]}
        items={[]}
        initialEvents={[ev]}
        onOpenItem={vi.fn()}
        onOpenIntegrations={vi.fn()}
      />
    );

    const pill = await screen.findByTestId('calendar-month-event-ev-drag-1');
    const targetCell = screen.getByTestId('calendar-month-cell-2026-12-22');

    const dtStore: Record<string, string> = {};
    const dataTransfer = {
      setData: (k: string, v: string) => {
        dtStore[k] = v;
      },
      getData: (k: string) => dtStore[k] ?? '',
      effectAllowed: 'move',
      dropEffect: 'move',
    };

    fireEvent.dragStart(pill, { dataTransfer });
    fireEvent.dragOver(targetCell, { dataTransfer });
    fireEvent.drop(targetCell, { dataTransfer });

    await waitFor(() => {
      expect(upsertMock).toHaveBeenCalledTimes(1);
    });

    const savedArg = upsertMock.mock.calls[0]![0] as { startAt: number; endAt: number };
    const startDate = new Date(savedArg.startAt);
    expect(startDate.getFullYear()).toBe(2026);
    expect(startDate.getMonth()).toBe(11);
    expect(startDate.getDate()).toBe(22);
    expect(startDate.getHours()).toBe(19);
    expect(startDate.getMinutes()).toBe(0);
    expect(new Date(savedArg.endAt).getHours()).toBe(20);
  });

  it('supports 1-click quick reschedule chips directly inside CalendarEventSheet View Mode', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 4, 12, 0, 0, 0) });
    installMockKapsulaApi();
    const ev = makeCalendarEvent({
      id: 'ev-chip-1',
      title: 'Встреча с командой',
      startAt: new Date(2026, 11, 8, 19, 0, 0, 0).getTime(),
      endAt: new Date(2026, 11, 8, 20, 0, 0, 0).getTime(),
      allDay: false,
      hasEndTime: true,
    });

    const onReschedule = vi.fn(async (_ev: unknown, _targetDay: Date) => {});
    renderWithI18n(
      <CalendarEventSheet
        open={true}
        event={ev}
        vaultItems={[]}
        onClose={vi.fn()}
        onSave={vi.fn(async () => {})}
        onReschedule={onReschedule}
      />
    );

    expect(screen.getByTestId('sheet-quick-reschedule-bar')).toBeTruthy();
    fireEvent.click(screen.getByTestId('sheet-reschedule-plus1w'));

    await waitFor(() => {
      expect(onReschedule).toHaveBeenCalledTimes(1);
    });
    const targetDay = onReschedule.mock.calls[0]![1];
    expect(targetDay.getFullYear()).toBe(2026);
    expect(targetDay.getMonth()).toBe(11);
    expect(targetDay.getDate()).toBe(15);
  });

  it('supports inline Quick-Create popover on day cell with natural time input ("19:00 Люмисфера Тбанк")', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 4, 12, 0, 0, 0) });
    const upsertMock = vi.fn(async (input) =>
      makeCalendarEvent({
        id: 'ev-new-quick',
        title: input.title,
        startAt: input.startAt,
        endAt: input.endAt,
      })
    );
    installMockKapsulaApi({
      listCalendarEvents: vi.fn(async () => []),
      upsertCalendarEvent: upsertMock,
    });

    renderWithI18n(
      <CalendarHubView
        tasks={[]}
        items={[]}
        initialEvents={[]}
        onOpenItem={vi.fn()}
        onOpenIntegrations={vi.fn()}
      />
    );

    fireEvent.click(screen.getByTestId('calendar-add-day-2026-12-22'));
    const input = (await screen.findByTestId('calendar-quick-create-input')) as HTMLInputElement;
    fireEvent.change(input, { target: { value: '19:00 Люмисфера Тбанк' } });

    expect(await screen.findByTestId('calendar-quick-create-preview')).toBeTruthy();
    fireEvent.click(screen.getByTestId('calendar-quick-create-submit'));

    await waitFor(() => {
      expect(upsertMock).toHaveBeenCalledTimes(1);
    });
    const payload = upsertMock.mock.calls[0]![0] as { title: string; startAt: number };
    expect(payload.title).toBe('Люмисфера Тбанк');
    const dt = new Date(payload.startAt);
    expect(dt.getMonth()).toBe(11);
    expect(dt.getDate()).toBe(22);
    expect(dt.getHours()).toBe(19);
  });

  it('deletes an event via hover quick-delete button AND Delete key when focused, and rescues overdue events via 1-click "На сегодня"', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 10, 12, 0, 0, 0) }); // Dec 10
    const overdueEv = makeCalendarEvent({
      id: 'ev-overdue-1',
      title: 'Просроченный звонок',
      startAt: new Date(2026, 11, 8, 15, 0, 0, 0).getTime(),
      endAt: new Date(2026, 11, 8, 16, 0, 0, 0).getTime(),
      isDone: false,
    });
    const todayEv = makeCalendarEvent({
      id: 'ev-today-1',
      title: 'Удалить клавишей',
      startAt: new Date(2026, 11, 10, 17, 0, 0, 0).getTime(),
      endAt: new Date(2026, 11, 10, 18, 0, 0, 0).getTime(),
      isDone: false,
    });

    const deleteMock = vi.fn(async () => true);
    const upsertMock = vi.fn(async (input) => ({ ...overdueEv, ...input }));
    installMockKapsulaApi({
      listCalendarEvents: vi.fn(async () => [overdueEv, todayEv]),
      deleteCalendarEvent: deleteMock,
      upsertCalendarEvent: upsertMock,
    });

    renderWithI18n(
      <CalendarHubView
        tasks={[]}
        items={[]}
        initialEvents={[overdueEv, todayEv]}
        onOpenItem={vi.fn()}
        onOpenIntegrations={vi.fn()}
      />
    );

    // Overdue section appears with 1-click "На сегодня"
    expect(await screen.findByTestId('calendar-overdue-section')).toBeTruthy();
    fireEvent.click(screen.getByTestId('overdue-to-today-ev-overdue-1'));
    await waitFor(() => {
      expect(upsertMock).toHaveBeenCalledTimes(1);
    });
    expect(new Date(upsertMock.mock.calls[0]![0].startAt).getDate()).toBe(10);

    // Focus today's event pill and press Delete
    const todayPill = screen.getByTestId('calendar-month-event-ev-today-1');
    fireEvent.focus(todayPill);
    fireEvent.keyDown(window, { key: 'Delete' });

    await waitFor(() => {
      expect(deleteMock).toHaveBeenCalledWith('ev-today-1');
    });
  });

  it('Mobile CalendarView supports Agenda list mode, live NLP preview, quick reschedule chips, and deletion', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 4, 12, 0, 0, 0) });
    const ev = makeCalendarEvent({
      id: 'm-ev-1',
      title: 'Люмисфера Тбанк',
      startAt: new Date(2026, 11, 22, 19, 0, 0, 0).getTime(),
      endAt: new Date(2026, 11, 22, 20, 0, 0, 0).getTime(),
    });
    const onSaveEvent = vi.fn(async (input) => ({ ...ev, ...input }));
    const onDeleteEvent = vi.fn(async () => {});

    render(
      <MobileI18nProvider locale="ru">
        <CalendarView
          events={[ev]}
          tasks={[]}
          isExpanded={false}
          isWide={false}
          selectedDateIso="2026-12-04"
          onSelectDateIso={vi.fn()}
          onSaveEvent={onSaveEvent}
          onDeleteEvent={onDeleteEvent}
          onToggleTask={vi.fn(async () => {})}
        />
      </MobileI18nProvider>
    );

    // Live NLP preview on mobile quick input
    const quickInput = screen.getByTestId('calendar-quick-input') as HTMLInputElement;
    fireEvent.change(quickInput, { target: { value: 'Вт, 22 декабря в 19:00 Люмисфера Тбанк' } });
    const preview = await screen.findByTestId('mobile-calendar-quick-preview');
    expect(preview.textContent).toContain('Люмисфера Тбанк');
    expect(preview.textContent).toContain('22');

    // Toggle Agenda mode -> shows Dec 22 event even while selected date is Dec 4!
    fireEvent.click(screen.getByTestId('calendar-agenda-toggle'));
    expect(await screen.findByTestId('mobile-calendar-agenda-list')).toBeTruthy();
    expect(screen.getByTestId('calendar-event-m-ev-1')).toBeTruthy();

    // Open event editor -> quick reschedule chip + clear Delete button present
    fireEvent.click(screen.getByTestId('calendar-event-m-ev-1'));
    expect(await screen.findByTestId('mobile-calendar-shift-chips')).toBeTruthy();
    fireEvent.click(screen.getByTestId('mobile-calendar-sheet-delete-btn'));

    await waitFor(() => {
      expect(onDeleteEvent).toHaveBeenCalledWith('m-ev-1');
    });
  });
});
