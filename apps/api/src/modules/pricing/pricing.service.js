import { pool } from '../../db/pool.js';

const DEFAULT_PRICING = {
  platformHourlyRate: 2.5,
  platformDailyRate: 18,
  platformUnlockFee: 0.5,
  currency: 'INR',
  overdueMinutesThreshold: 15
};

function configuredNumber(value, fallback) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

export async function getPricingDefaults(db = pool) {
  const result = await db.query("SELECT value FROM platform_settings WHERE key = 'pricing_defaults'");
  const value = result.rows[0]?.value || {};

  return {
    platformHourlyRate: configuredNumber(value.platformHourlyRate, DEFAULT_PRICING.platformHourlyRate),
    platformDailyRate: configuredNumber(value.platformDailyRate, DEFAULT_PRICING.platformDailyRate),
    platformUnlockFee: configuredNumber(value.platformUnlockFee, DEFAULT_PRICING.platformUnlockFee),
    currency: value.currency || DEFAULT_PRICING.currency,
    overdueMinutesThreshold: configuredNumber(value.overdueMinutesThreshold, DEFAULT_PRICING.overdueMinutesThreshold)
  };
}

export function resolveBicyclePricing(bicycle, pricingDefaults) {
  const isPlatform = bicycle.ownership_type === 'platform';
  return {
    hourlyRate: isPlatform
      ? pricingDefaults.platformHourlyRate
      : Number(bicycle.listing_hourly_price ?? bicycle.hourly_price ?? pricingDefaults.platformHourlyRate),
    dailyRate: isPlatform
      ? pricingDefaults.platformDailyRate
      : Number(bicycle.listing_daily_price ?? bicycle.daily_price ?? pricingDefaults.platformDailyRate),
    unlockFee: isPlatform ? pricingDefaults.platformUnlockFee : 0,
    currency: pricingDefaults.currency,
    overdueMinutesThreshold: pricingDefaults.overdueMinutesThreshold
  };
}

export function calculateFare({ hourlyRate, dailyRate, unlockFee = 0, durationMinutes }) {
  const hours = Math.max(Number(durationMinutes) / 60, 0.5);
  const baseFare = dailyRate != null && hours >= 6
    ? Math.ceil(hours / 24) * Number(dailyRate)
    : Math.max(Number(hourlyRate) * hours, Number(hourlyRate) * 0.5);
  return Number((baseFare + Number(unlockFee || 0)).toFixed(2));
}
