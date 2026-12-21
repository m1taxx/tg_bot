import { escapeHtml } from './format.js';

/**
 * Bounded Levenshtein character edit distance for the anti-typo filter.
 * Caps computation work on very long messages so V8 isolate stays fast.
 */
export function charEditDistance(a, b) {
  const s1 = String(a ?? '');
  const s2 = String(b ?? '');
  if (s1 === s2) return 0;

  const len1 = s1.length;
  const len2 = s2.length;
  if (len1 === 0) return len2;
  if (len2 === 0) return len1;

  // Quick length delta check
  if (Math.abs(len1 - len2) > 100) return Math.abs(len1 - len2);

  // Strip common prefix and suffix to shrink matrix
  let start = 0;
  while (start < len1 && start < len2 && s1[start] === s2[start]) start++;

  let end1 = len1;
  let end2 = len2;
  while (end1 > start && end2 > start && s1[end1 - 1] === s2[end2 - 1]) {
    end1--;
    end2--;
  }

  const m = end1 - start;
  const n = end2 - start;
  if (m === 0) return n;
  if (n === 0) return m;
  if (m * n > 40000) return Math.max(m, n);

  const prev = new Array(n + 1);
  const curr = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    const c1 = s1.charCodeAt(start + i - 1);
    for (let j = 1; j <= n; j++) {
      const cost = c1 === s2.charCodeAt(start + j - 1) ? 0 : 1;
      curr[j] = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost
      );
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j];
  }

  return prev[n];
}

/**
 * Returns true if the edit should be ignored as a minor typo.
 * Default threshold minDiffChars = 3 ignores edits of <= 2 chars.
 */
export function isMinorTypo(oldText, newText, minDiffChars = 3) {
  const a = String(oldText ?? '').trim();
  const b = String(newText ?? '').trim();
  if (a === b) return true;
  if (a.length === 0 || b.length === 0) return false;
  return charEditDistance(a, b) < minDiffChars;
}

/**
 * Splits text into word/whitespace tokens preserving exact spacing.
 */
function tokenizeWords(str) {
  return String(str ?? '').match(/\S+|\s+/g) || [];
}

/**
 * Word-level LCS diff formatted as Telegram HTML:
 * unchanged words stay plain, removed -> <s>old</s>, added -> <b>new</b>.
 * Falls back to side-by-side blocks if message is too large for LCS matrix.
 */
export function buildWordDiffHtml(oldText, newText, labels = { old: 'Before:', next: 'After:' }) {
  const aTokens = tokenizeWords(oldText);
  const bTokens = tokenizeWords(newText);

  const m = aTokens.length;
  const n = bTokens.length;

  // Guard against O(m*n) blow-up on giant texts
  if (m * n > 25000) {
    return (
      `<b>${escapeHtml(labels.old)}</b>\n<s>${escapeHtml(oldText)}</s>\n\n` +
      `<b>${escapeHtml(labels.next)}</b>\n<b>${escapeHtml(newText)}</b>`
    );
  }

  // LCS DP table
  const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (aTokens[i] === bTokens[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  // Walk DP table and group consecutive del / ins chunks for cleaner output
  const ops = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (aTokens[i] === bTokens[j]) {
      ops.push({ type: 'eq', text: aTokens[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      ops.push({ type: 'del', text: aTokens[i] });
      i++;
    } else {
      ops.push({ type: 'ins', text: bTokens[j] });
      j++;
    }
  }
  while (i < m) ops.push({ type: 'del', text: aTokens[i++] });
  while (j < n) ops.push({ type: 'ins', text: bTokens[j++] });

  // Merge adjacent ops of same type so <s>foo</s> <s>bar</s> becomes <s>foo bar</s>
  const merged = [];
  for (const op of ops) {
    if (merged.length > 0 && merged[merged.length - 1].type === op.type) {
      merged[merged.length - 1].text += op.text;
    } else {
      merged.push({ ...op });
    }
  }

  // Pair consecutive del + ins as "<s>old</s> → <b>new</b>"
  let out = '';
  for (let k = 0; k < merged.length; k++) {
    const cur = merged[k];
    const nxt = merged[k + 1];

    if (cur.type === 'del' && nxt && nxt.type === 'ins') {
      const delText = cur.text.trim();
      const insText = nxt.text.trim();
      if (delText && insText) {
        out += `<s>${escapeHtml(delText)}</s> → <b>${escapeHtml(insText)}</b>`;
      } else if (delText) {
        out += `<s>${escapeHtml(delText)}</s>`;
      } else if (insText) {
        out += `<b>${escapeHtml(insText)}</b>`;
      }
      if (cur.text.endsWith(' ') || nxt.text.endsWith(' ')) out += ' ';
      k++;
    } else if (cur.type === 'del') {
      out += `<s>${escapeHtml(cur.text)}</s>`;
    } else if (cur.type === 'ins') {
      out += `<b>${escapeHtml(cur.text)}</b>`;
    } else {
      out += escapeHtml(cur.text);
    }
  }

  return out.trim();
}
