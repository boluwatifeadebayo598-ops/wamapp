import React from 'react';
import { Sheet, SheetRow } from './ui';

function at(base: Date, dayOffset: number, hour: number): Date {
  const d = new Date(base);
  d.setDate(d.getDate() + dayOffset);
  d.setHours(hour, 0, 0, 0);
  return d;
}

export function schedulePresets(now = new Date()): { label: string; sub: string; date: Date }[] {
  const fmt = (d: Date) => d.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  const out: { label: string; date: Date }[] = [
    { label: 'In 1 hour', date: new Date(now.getTime() + 3600_000) },
    { label: 'In 3 hours', date: new Date(now.getTime() + 3 * 3600_000) },
  ];
  const tonight = at(now, 0, 20);
  if (tonight.getTime() > now.getTime() + 15 * 60_000) out.push({ label: 'Tonight 8:00 PM', date: tonight });
  out.push({ label: 'Tomorrow 8:00 AM', date: at(now, 1, 8) });
  out.push({ label: 'Tomorrow 1:00 PM', date: at(now, 1, 13) });
  const daysToMon = ((8 - now.getDay()) % 7) || 7;
  out.push({ label: 'Next Monday 8:00 AM', date: at(now, daysToMon, 8) });
  return out.map((o) => ({ ...o, sub: fmt(o.date) }));
}

/** Pick when a message should go out. The server stores it and delivers it at that time. */
export function ScheduleSheet({ visible, onClose, onPick }: { visible: boolean; onClose: () => void; onPick: (d: Date) => void }) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Send later">
      {schedulePresets().map((p) => (
        <SheetRow key={p.label} icon="time-outline" label={p.label} sub={p.sub} onPress={() => onPick(p.date)} />
      ))}
    </Sheet>
  );
}
