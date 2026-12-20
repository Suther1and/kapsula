import { interpolate } from './core';
import type { AppLocale, TranslationParams } from './types';

export const calendarExtraRu = {
  'cal.shift.title': 'Перенести',
  'cal.shift.today': 'Сегодня',
  'cal.shift.tomorrow': 'Завтра',
  'cal.shift.plus1d': '+1 день',
  'cal.shift.plus1w': '+1 неделя',
  'cal.shift.weekend': 'На выходные',
  'cal.shift.pickDate': 'Выбрать дату',
  'cal.shift.toToday': 'На сегодня',

  'cal.ctx.edit': 'Редактировать',
  'cal.ctx.openSource': 'Открыть источник',
  'cal.ctx.moveToday': 'Перенести на сегодня',
  'cal.ctx.movePlus1d': 'Перенести на +1 день',
  'cal.ctx.movePlus1w': 'Перенести на +1 неделю',
  'cal.ctx.moveWeekend': 'Перенести на выходные',
  'cal.ctx.rescheduleSub': 'Перенести…',
  'cal.ctx.clearReminder': 'Убрать напоминание',
  'cal.ctx.clearDue': 'Убрать срок',

  'cal.quickPop.placeholder': '19:00 Встреча или 14:00–15:30 Созвон…',
  'cal.quickPop.createBtn': 'Создать',
  'cal.quickPop.fullEditor': 'Подробнее…',
  'cal.quickPop.timePresets': 'Быстрое время',

  'cal.toast.deletedUndo': 'Событие «{title}» удалено',
  'cal.toast.restored': 'Событие восстановлено',
  'cal.toast.reminderCleared': 'Напоминание «{title}» убрано',
  'cal.toast.reminderRestored': 'Напоминание восстановлено',
  'cal.toast.reminderMoved': 'Напоминание перенесено на {date}',
  'cal.toast.taskMoved': 'Срок задачи перенесён на {date}',
  'cal.toast.taskDueCleared': 'Срок задачи убран',
  'cal.toast.taskDueRestored': 'Срок задачи восстановлен',
  'cal.toast.undoAction': 'Отменить',

  'cal.overdue.heading': 'Просрочено',
  'cal.overdue.badge': 'Просрочено',
  'cal.overdue.count': 'Просрочено: {count}',
  'cal.summary.todayCount': 'Сегодня: {count}',
  'cal.summary.freeToday': 'Сегодня свободно',

  'cal.agenda.filterAll': 'Все',
  'cal.agenda.filterEvents': 'События',
  'cal.agenda.filterTasks': 'Задачи',
  'cal.agenda.filterOverdue': 'Просрочено',
  'cal.agenda.emptyFiltered': 'По выбранному фильтру событий нет',

  'cal.drop.moveTo': 'Перенести на {date}',
  'cal.drop.moveToSlot': '{time} · перенести сюда',

  'cal.aria.quickReschedule': 'Быстро перенести',
  'cal.aria.quickEdit': 'Редактировать событие',
  'cal.aria.quickDelete': 'Удалить событие',
  'cal.aria.deleteSelectedHint': 'Del — удалить выбранное',

  'cal.sheet.quickReschedule': 'Быстрый перенос',
  'cal.sheet.duplicateAria': 'Дублировать событие',
  'cal.sheet.openSource': 'Открыть источник',
  'cal.sheet.reminderLinked': 'Напоминание активно',
  'cal.sheet.timePresets': 'Быстрый выбор времени',

  'cal.mobile.modeAgenda': 'Список',
  'cal.mobile.agendaEmpty': 'Предстоящих событий пока нет',
  'cal.mobile.agendaSubtitle': 'Все ближайшие события и задачи',
  'cal.mobile.deleteBtn': 'Удалить событие',
  'cal.mobile.markDone': 'Отметить выполненным',
  'cal.mobile.markUndone': 'Вернуть в работу',
  'cal.mobile.movedTo': 'Перенесено на {date}',
} as const;

export type CalendarExtraKey = keyof typeof calendarExtraRu;

export const calendarExtraEn: Record<CalendarExtraKey, string> = {
  'cal.shift.title': 'Reschedule',
  'cal.shift.today': 'Today',
  'cal.shift.tomorrow': 'Tomorrow',
  'cal.shift.plus1d': '+1 day',
  'cal.shift.plus1w': '+1 week',
  'cal.shift.weekend': 'Weekend',
  'cal.shift.pickDate': 'Pick a date',
  'cal.shift.toToday': 'To today',

  'cal.ctx.edit': 'Edit',
  'cal.ctx.openSource': 'Open source',
  'cal.ctx.moveToday': 'Move to today',
  'cal.ctx.movePlus1d': 'Move +1 day',
  'cal.ctx.movePlus1w': 'Move +1 week',
  'cal.ctx.moveWeekend': 'Move to weekend',
  'cal.ctx.rescheduleSub': 'Reschedule…',
  'cal.ctx.clearReminder': 'Clear reminder',
  'cal.ctx.clearDue': 'Clear due date',

  'cal.quickPop.placeholder': '19:00 Meeting or 14:00–15:30 Sync…',
  'cal.quickPop.createBtn': 'Create',
  'cal.quickPop.fullEditor': 'More details…',
  'cal.quickPop.timePresets': 'Quick time',

  'cal.toast.deletedUndo': 'Deleted "{title}"',
  'cal.toast.restored': 'Event restored',
  'cal.toast.reminderCleared': 'Cleared reminder "{title}"',
  'cal.toast.reminderRestored': 'Reminder restored',
  'cal.toast.reminderMoved': 'Reminder moved to {date}',
  'cal.toast.taskMoved': 'Task moved to {date}',
  'cal.toast.taskDueCleared': 'Task due date cleared',
  'cal.toast.taskDueRestored': 'Task due date restored',
  'cal.toast.undoAction': 'Undo',

  'cal.overdue.heading': 'Overdue',
  'cal.overdue.badge': 'Overdue',
  'cal.overdue.count': '{count} overdue',
  'cal.summary.todayCount': 'Today: {count}',
  'cal.summary.freeToday': 'Clear today',

  'cal.agenda.filterAll': 'All',
  'cal.agenda.filterEvents': 'Events',
  'cal.agenda.filterTasks': 'Tasks',
  'cal.agenda.filterOverdue': 'Overdue',
  'cal.agenda.emptyFiltered': 'No items match this filter',

  'cal.drop.moveTo': 'Move to {date}',
  'cal.drop.moveToSlot': '{time} · drop here',

  'cal.aria.quickReschedule': 'Quick reschedule',
  'cal.aria.quickEdit': 'Edit event',
  'cal.aria.quickDelete': 'Delete event',
  'cal.aria.deleteSelectedHint': 'Del to delete selected',

  'cal.sheet.quickReschedule': 'Quick reschedule',
  'cal.sheet.duplicateAria': 'Duplicate event',
  'cal.sheet.openSource': 'Open source',
  'cal.sheet.reminderLinked': 'Reminder active',
  'cal.sheet.timePresets': 'Quick time',

  'cal.mobile.modeAgenda': 'Agenda',
  'cal.mobile.agendaEmpty': 'No upcoming events yet',
  'cal.mobile.agendaSubtitle': 'All upcoming events and tasks',
  'cal.mobile.deleteBtn': 'Delete event',
  'cal.mobile.markDone': 'Mark done',
  'cal.mobile.markUndone': 'Mark undone',
  'cal.mobile.movedTo': 'Moved to {date}',
};

export function tCal(
  locale: AppLocale,
  key: CalendarExtraKey,
  params?: TranslationParams
): string {
  const template = locale === 'en' ? calendarExtraEn[key] : calendarExtraRu[key];
  return interpolate(template, params);
}
