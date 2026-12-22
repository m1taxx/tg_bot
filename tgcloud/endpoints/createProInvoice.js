import { api } from 'sdk';
import { BOT_CONFIG } from '../lib/config.js';
import { getUserById } from '../lib/db_helpers.js';
import { detectLang, t } from '../lib/i18n.js';

/**
 * Creates a Telegram Stars (XTR) invoice link for opening directly inside the Mini App
 * via Telegram.WebApp.openInvoice(res.invoiceUrl, callback).
 * Called via: Telegram.WebApp.Serverless.call('createProInvoice', { planId: 'pro_1m' | 'pro_6m' })
 */
export default async function (input, ctx) {
  const userId = ctx.initData?.user?.id;
  if (!userId) {
    return { ok: false, error: 'Unauthorized' };
  }

  const rawPlan = String(input?.planId || input?.plan || '').trim().toLowerCase();
  const PLAN_ALIASES = {
    '1m': 'pro_1m',
    pro_1m: 'pro_1m',
    '6m': 'pro_6m',
    pro_6m: 'pro_6m',
  };
  const planId = PLAN_ALIASES[rawPlan];
  const plan = planId ? BOT_CONFIG.plans[planId] : null;
  if (!plan) {
    return { ok: false, error: 'Invalid plan' };
  }

  const user = await getUserById(userId);
  const lang = user?.lang || detectLang(ctx.initData?.user?.language_code);
  const strings = t(lang);

  const title = planId === 'pro_6m' ? strings.invoice_title_6m : strings.invoice_title_1m;

  try {
    const invoiceUrl = await api.createInvoiceLink({
      title,
      description: strings.invoice_desc(plan.days),
      payload: `${plan.id}:${userId}`,
      provider_token: '',
      currency: 'XTR',
      prices: [{ label: title, amount: plan.stars }],
    });

    return {
      ok: true,
      invoiceUrl,
      planId: plan.id,
      stars: plan.stars,
      days: plan.days,
    };
  } catch (err) {
    console.warn('createProInvoice error:', err?.description || err?.message || err);
    return { ok: false, error: 'Failed to create invoice' };
  }
}
