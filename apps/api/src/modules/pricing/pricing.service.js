import { pool } from '../../db/pool.js';

const DEFAULT_PRICING = {
  platformRatePerKm: 3,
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
    platformRatePerKm: configuredNumber(value.platformRatePerKm, DEFAULT_PRICING.platformRatePerKm),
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
    ratePerKm: isPlatform ? pricingDefaults.platformRatePerKm : null,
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

export function estimateRideDistanceKm(durationMinutes) {
  return Number(Math.max(0.8, Number(durationMinutes) * 0.22).toFixed(2));
}

export function calculateFare({ ratePerKm = null, distanceKm = null, hourlyRate, dailyRate, unlockFee = 0, durationMinutes }) {
  if (ratePerKm != null && distanceKm != null) {
    return Number((Number(ratePerKm) * Number(distanceKm) + Number(unlockFee || 0)).toFixed(2));
  }

  const hours = Math.max(Number(durationMinutes) / 60, 0.5);
  const baseFare = dailyRate != null && hours >= 6
    ? Math.ceil(hours / 24) * Number(dailyRate)
    : Math.max(Number(hourlyRate) * hours, Number(hourlyRate) * 0.5);
  return Number((baseFare + Number(unlockFee || 0)).toFixed(2));
}
