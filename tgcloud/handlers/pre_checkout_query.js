import { api } from 'sdk';
import { BOT_CONFIG } from '../lib/config.js';

export default async function (preCheckoutQuery) {
  if (!preCheckoutQuery || !preCheckoutQuery.id) return;

  const payload = String(preCheckoutQuery.invoice_payload || '');
  const [planId] = payload.split(':');
  const plan = BOT_CONFIG.plans[planId];

  const isValid =
    Boolean(plan) &&
    preCheckoutQuery.currency === 'XTR' &&
    Number(preCheckoutQuery.total_amount) === plan.stars;

  if (!isValid) {
    await api
      .answerPreCheckoutQuery({
        pre_checkout_query_id: preCheckoutQuery.id,
        ok: false,
        error_message: 'Invalid plan or amount. Please try opening /pro again.',
      })
      .catch((err) => {
        console.warn('answerPreCheckoutQuery reject error:', err?.description || err?.message || err);
      });
    return;
  }

  await api
    .answerPreCheckoutQuery({
      pre_checkout_query_id: preCheckoutQuery.id,
      ok: true,
    })
    .catch((err) => {
      console.warn('answerPreCheckoutQuery ok error:', err?.description || err?.message || err);
    });
}
