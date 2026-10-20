/**
 * Appointment slots at a security office, worked out in the campus time zone
 * so "09:00" means 9 am on campus regardless of where the server runs.
 */
import { Appointment, getSettings } from '../models/index.js';
import { env } from '../config/env.js';

const MIN = 60 * 1000;

function offsetMinutes(date, tz) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value])
  );
  const asUTC = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return Math.round((asUTC - date.getTime()) / MIN);
}

/** The instant that is `hhmm` on `day` (YYYY-MM-DD) in the campus time zone. */
export function campusTime(day, hhmm, tz = env.campusTz) {
  const [y, m, d] = day.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  return new Date(guess - offsetMinutes(new Date(guess), tz) * MIN);
}

/** YYYY-MM-DD of an instant, on campus. */
export function campusDay(date, tz = env.campusTz) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

export function addDays(day, n) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Every slot start for an office on one campus day. */
export function slotStarts(office, day) {
  const open = campusTime(day, office.opensAt);
  const close = campusTime(day, office.closesAt);
  const out = [];
  for (let t = open.getTime(); t + office.slotMinutes * MIN <= close.getTime(); t += office.slotMinutes * MIN) out.push(new Date(t));
  return out;
}

const LEAD = 15 * MIN; // can't book a slot starting in the next 15 minutes

/**
 * Available slots for the next N days: [{ day, slots: [{ start, end, left }] }].
 */
export async function availableSlots(office, now = new Date()) {
  const { appointmentDaysAhead } = await getSettings();
  const today = campusDay(now);
  const last = addDays(today, appointmentDaysAhead);
  const booked = await Appointment.find({
    office: office._id,
    status: 'booked',
    slotStart: { $gte: campusTime(today, '00:00'), $lt: campusTime(last, '00:00') },
  }).select('slotStart');
  const counts = new Map();
  for (const a of booked) counts.set(a.slotStart.getTime(), (counts.get(a.slotStart.getTime()) ?? 0) + 1);

  const days = [];
  for (let i = 0; i < appointmentDaysAhead; i += 1) {
    const day = addDays(today, i);
    const slots = slotStarts(office, day)
      .filter((s) => s.getTime() >= now.getTime() + LEAD)
      .map((s) => ({
        start: s.toISOString(),
        end: new Date(s.getTime() + office.slotMinutes * MIN).toISOString(),
        left: Math.max(0, office.visitorsPerSlot - (counts.get(s.getTime()) ?? 0)),
      }));
    if (slots.length) days.push({ day, slots });
  }
  return days;
}

/** Throws a message if `start` isn't a real, future, bookable slot at this office. */
export async function checkSlot(office, start, now = new Date()) {
  const { appointmentDaysAhead } = await getSettings();
  const day = campusDay(start);
  const valid = slotStarts(office, day).some((s) => s.getTime() === start.getTime());
  if (!valid) return 'That time is not one of the office\'s appointment slots.';
  if (start.getTime() < now.getTime() + LEAD) return 'That slot has already started. Pick a later one.';
  if (day >= addDays(campusDay(now), appointmentDaysAhead)) return `You can book up to ${appointmentDaysAhead} days ahead.`;
  const taken = await Appointment.countDocuments({ office: office._id, slotStart: start, status: 'booked' });
  if (taken >= office.visitorsPerSlot) return 'That slot just filled up. Pick another time.';
  return null;
}
