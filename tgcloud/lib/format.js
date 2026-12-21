export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function formatSenderName(fromUser, fallback = 'User') {
  if (!fromUser) return fallback;
  const parts = [fromUser.first_name, fromUser.last_name].filter(Boolean);
  const fullName = parts.join(' ').trim();
  if (fullName) {
    return fromUser.username ? `${fullName} (@${fromUser.username})` : fullName;
  }
  if (fromUser.username) return `@${fromUser.username}`;
  return fallback;
}

export function formatDuration(seconds, strings) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  if (s < 60) {
    return `${s} ${strings.unit_sec}`;
  }
  if (s < 3600) {
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return rem > 0
      ? `${m} ${strings.unit_min} ${rem} ${strings.unit_sec}`
      : `${m} ${strings.unit_min}`;
  }
  if (s < 86400) {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return m > 0
      ? `${h} ${strings.unit_h} ${m} ${strings.unit_min}`
      : `${h} ${strings.unit_h}`;
  }
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  return h > 0
    ? `${d} ${strings.unit_d} ${h} ${strings.unit_h}`
    : `${d} ${strings.unit_d}`;
}

export function truncate(str, maxLen = 3500) {
  const s = String(str ?? '');
  if (s.length <= maxLen) return s;
  return s.slice(0, maxLen - 1) + '…';
}

export function formatHourUtc(hour) {
  const h = Math.max(0, Math.min(23, Number(hour) || 0));
  const next = (h + 1) % 24;
  return `${String(h).padStart(2, '0')}:00–${String(next).padStart(2, '0')}:00`;
}
