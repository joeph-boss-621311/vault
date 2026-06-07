// =========================================================
// ShipTrack — Country & City Data
// Lightweight dataset of major countries with their main cities + coordinates
// Easily expandable. Upgrade to a maps API later for full coverage.
// =========================================================

export const COUNTRIES = [
  { code: 'NG', name: 'Nigeria', cities: [
    { name: 'Lagos',     lat: 6.5244,  lng: 3.3792 },
    { name: 'Abuja',     lat: 9.0765,  lng: 7.3986 },
    { name: 'Kano',      lat: 12.0022, lng: 8.5920 },
    { name: 'Ibadan',    lat: 7.3775,  lng: 3.9470 },
    { name: 'Port Harcourt', lat: 4.8156, lng: 7.0498 }
  ]},
  { code: 'GH', name: 'Ghana', cities: [
    { name: 'Accra',     lat: 5.6037,  lng: -0.1870 },
    { name: 'Kumasi',    lat: 6.6885,  lng: -1.6244 },
    { name: 'Tamale',    lat: 9.4034,  lng: -0.8424 }
  ]},
  { code: 'KE', name: 'Kenya', cities: [
    { name: 'Nairobi',   lat: -1.2921, lng: 36.8219 },
    { name: 'Mombasa',   lat: -4.0435, lng: 39.6682 }
  ]},
  { code: 'ZA', name: 'South Africa', cities: [
    { name: 'Johannesburg', lat: -26.2041, lng: 28.0473 },
    { name: 'Cape Town', lat: -33.9249, lng: 18.4241 },
    { name: 'Durban',    lat: -29.8587, lng: 31.0218 }
  ]},
  { code: 'EG', name: 'Egypt', cities: [
    { name: 'Cairo',     lat: 30.0444, lng: 31.2357 },
    { name: 'Alexandria', lat: 31.2001, lng: 29.9187 }
  ]},
  { code: 'MA', name: 'Morocco', cities: [
    { name: 'Casablanca', lat: 33.5731, lng: -7.5898 },
    { name: 'Rabat',     lat: 34.0209, lng: -6.8416 }
  ]},

  // Americas
  { code: 'US', name: 'United States', cities: [
    { name: 'New York',  lat: 40.7128, lng: -74.0060 },
    { name: 'Los Angeles', lat: 34.0522, lng: -118.2437 },
    { name: 'Chicago',   lat: 41.8781, lng: -87.6298 },
    { name: 'Houston',   lat: 29.7604, lng: -95.3698 },
    { name: 'Miami',     lat: 25.7617, lng: -80.1918 },
    { name: 'Atlanta',   lat: 33.7490, lng: -84.3880 }
  ]},
  { code: 'CA', name: 'Canada', cities: [
    { name: 'Toronto',   lat: 43.6532, lng: -79.3832 },
    { name: 'Vancouver', lat: 49.2827, lng: -123.1207 },
    { name: 'Montreal',  lat: 45.5017, lng: -73.5673 }
  ]},
  { code: 'MX', name: 'Mexico', cities: [
    { name: 'Mexico City', lat: 19.4326, lng: -99.1332 },
    { name: 'Guadalajara', lat: 20.6597, lng: -103.3496 }
  ]},
  { code: 'BR', name: 'Brazil', cities: [
    { name: 'São Paulo',     lat: -23.5505, lng: -46.6333 },
    { name: 'Rio de Janeiro', lat: -22.9068, lng: -43.1729 }
  ]},

  // Europe
  { code: 'GB', name: 'United Kingdom', cities: [
    { name: 'London',    lat: 51.5074, lng: -0.1278 },
    { name: 'Manchester', lat: 53.4808, lng: -2.2426 },
    { name: 'Birmingham', lat: 52.4862, lng: -1.8904 }
  ]},
  { code: 'FR', name: 'France', cities: [
    { name: 'Paris',     lat: 48.8566, lng: 2.3522 },
    { name: 'Marseille', lat: 43.2965, lng: 5.3698 },
    { name: 'Lyon',      lat: 45.7640, lng: 4.8357 }
  ]},
  { code: 'DE', name: 'Germany', cities: [
    { name: 'Berlin',    lat: 52.5200, lng: 13.4050 },
    { name: 'Munich',    lat: 48.1351, lng: 11.5820 },
    { name: 'Hamburg',   lat: 53.5511, lng: 9.9937 }
  ]},
  { code: 'IT', name: 'Italy', cities: [
    { name: 'Rome',      lat: 41.9028, lng: 12.4964 },
    { name: 'Milan',     lat: 45.4642, lng: 9.1900 }
  ]},
  { code: 'ES', name: 'Spain', cities: [
    { name: 'Madrid',    lat: 40.4168, lng: -3.7038 },
    { name: 'Barcelona', lat: 41.3851, lng: 2.1734 }
  ]},
  { code: 'NL', name: 'Netherlands', cities: [
    { name: 'Amsterdam', lat: 52.3676, lng: 4.9041 },
    { name: 'Rotterdam', lat: 51.9244, lng: 4.4777 }
  ]},

  // Asia
  { code: 'CN', name: 'China', cities: [
    { name: 'Shanghai',  lat: 31.2304, lng: 121.4737 },
    { name: 'Beijing',   lat: 39.9042, lng: 116.4074 },
    { name: 'Guangzhou', lat: 23.1291, lng: 113.2644 },
    { name: 'Shenzhen',  lat: 22.5431, lng: 114.0579 },
    { name: 'Hong Kong', lat: 22.3193, lng: 114.1694 }
  ]},
  { code: 'JP', name: 'Japan', cities: [
    { name: 'Tokyo',     lat: 35.6762, lng: 139.6503 },
    { name: 'Osaka',     lat: 34.6937, lng: 135.5023 }
  ]},
  { code: 'KR', name: 'South Korea', cities: [
    { name: 'Seoul',     lat: 37.5665, lng: 126.9780 },
    { name: 'Busan',     lat: 35.1796, lng: 129.0756 }
  ]},
  { code: 'IN', name: 'India', cities: [
    { name: 'Mumbai',    lat: 19.0760, lng: 72.8777 },
    { name: 'Delhi',     lat: 28.7041, lng: 77.1025 },
    { name: 'Bangalore', lat: 12.9716, lng: 77.5946 }
  ]},
  { code: 'AE', name: 'United Arab Emirates', cities: [
    { name: 'Dubai',     lat: 25.2048, lng: 55.2708 },
    { name: 'Abu Dhabi', lat: 24.4539, lng: 54.3773 }
  ]},
  { code: 'SA', name: 'Saudi Arabia', cities: [
    { name: 'Riyadh',    lat: 24.7136, lng: 46.6753 },
    { name: 'Jeddah',    lat: 21.4858, lng: 39.1925 }
  ]},
  { code: 'TR', name: 'Turkey', cities: [
    { name: 'Istanbul',  lat: 41.0082, lng: 28.9784 },
    { name: 'Ankara',    lat: 39.9334, lng: 32.8597 }
  ]},
  { code: 'SG', name: 'Singapore', cities: [
    { name: 'Singapore', lat: 1.3521,  lng: 103.8198 }
  ]},

  // Oceania
  { code: 'AU', name: 'Australia', cities: [
    { name: 'Sydney',    lat: -33.8688, lng: 151.2093 },
    { name: 'Melbourne', lat: -37.8136, lng: 144.9631 },
    { name: 'Brisbane',  lat: -27.4698, lng: 153.0251 }
  ]},
  { code: 'NZ', name: 'New Zealand', cities: [
    { name: 'Auckland',  lat: -36.8485, lng: 174.7633 },
    { name: 'Wellington', lat: -41.2865, lng: 174.7762 }
  ]}
];

// Helper: find a country by code or name
export function findCountry(query) {
  const q = (query || '').toString().trim().toLowerCase();
  return COUNTRIES.find(
    (c) => c.code.toLowerCase() === q || c.name.toLowerCase() === q
  );
}

// Helper: find a city in a country
export function findCity(countryQuery, cityQuery) {
  const country = findCountry(countryQuery);
  if (!country) return null;
  const q = (cityQuery || '').toString().trim().toLowerCase();
  return country.cities.find((c) => c.name.toLowerCase() === q);
}
