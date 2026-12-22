// Location helpers for both countries and subdivisions (ISO 3166-1 and ISO 3166-2)
import { ISO3166, type CountryData } from '../../../shared/iso3166';

interface Location {
  code: string;
  name: string;
}

const locationData: Readonly<Record<string, CountryData>> = ISO3166;

export const COUNTRIES: Location[] = Object.entries(locationData)
  .map(([code, data]) => ({
    code,
    name: data.name
  }))
  .sort((a, b) => a.name.localeCompare(b.name));

export const POPULAR_COUNTRIES: readonly string[] = ["US", "GB", "CA", "AU", "DE", "FR", "JP", "KR", "BR", "MX"];

// Falls back to the code if it isn't found
export function getCountryName(code: string | null | undefined): string {
  if (!code || code === 'XX' || code === '??') {
    return 'Earth';
  }
  const country = locationData[code];
  return country ? country.name : code;
}

// Sorted by name
export function getSubdivisionsForCountry(countryCode: string | null | undefined): Location[] {
  if (!countryCode || countryCode === 'XX') {
    return [];
  }

  const country = locationData[countryCode];
  if (!country || !country.divisions) {
    return [];
  }

  return Object.entries(country.divisions)
    .map(([code, name]) => ({ code, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function getSubdivisionName(code: string | null | undefined): string | null {
  if (!code) return null;

  const countryCode = code.split('-')[0];
  const country = locationData[countryCode];

  if (!country || !country.divisions) {
    return null;
  }

  return country.divisions[code] || null;
}
