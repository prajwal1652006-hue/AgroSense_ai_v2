export type GeocodeHit = {
  name: string;
  latitude: number;
  longitude: number;
  country?: string;
  admin1?: string;
};

export type CurrentConditions = {
  time: string;
  temperatureC: number;
  humidityPct: number | null;
  soilMoistureM3m3: number | null;
};

export type HourlyPoint = {
  time: string;
  temperatureC: number;
  humidityPct: number | null;
  soilMoistureM3m3: number | null;
  risk: number;
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export async function geocodeAddress(query: string): Promise<GeocodeHit | null> {
  const trimmed = query.trim();
  if (!trimmed) throw new Error("Enter a city, address, or place name first.");
  const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
  url.searchParams.set("name", trimmed);
  url.searchParams.set("count", "1");
  url.searchParams.set("language", "en");
  url.searchParams.set("format", "json");

  const response = await fetch(url.toString(), { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`Address search failed (${response.status}).`);
  const payload = (await response.json()) as { results?: GeocodeHit[] };
  const hit = payload.results?.[0];
  if (!hit || !Number.isFinite(hit.latitude) || !Number.isFinite(hit.longitude)) return null;
  return hit;
}

type OpenMeteoPayload = {
  current?: {
    time?: string;
    temperature_2m?: number;
    relative_humidity_2m?: number;
    soil_moisture_0_to_7cm?: number;
  };
  hourly?: {
    time?: string[];
    temperature_2m?: (number | null)[];
    relative_humidity_2m?: (number | null)[];
    soil_moisture_0_to_7cm?: (number | null)[];
  };
};

export function estimateNdviProxy(
  temperatureC: number | null,
  humidityPct: number | null,
  soilMoistureM3m3: number | null,
): number | null {
  // A transparent weather-only proxy, not remotely sensed NDVI.
  if (temperatureC == null || soilMoistureM3m3 == null) return null;
  const moistureSignal = clamp(soilMoistureM3m3 / 0.35, 0, 1);
  const humiditySignal = humidityPct == null ? 0.5 : clamp(humidityPct / 100, 0, 1);
  const temperaturePenalty = clamp(Math.abs(temperatureC - 22) / 30, 0, 1);
  return Number(clamp(0.18 + 0.38 * moistureSignal + 0.18 * humiditySignal - 0.12 * temperaturePenalty, 0.05, 0.9).toFixed(3));
}

export function cropStressRisk(
  temperatureC: number,
  humidityPct: number | null,
  soilMoistureM3m3: number | null,
  estimatedNdvi: number | null,
): number {
  const tempStress = clamp(Math.abs(temperatureC - 22) / 16, 0, 1);
  const humidityStress = humidityPct == null ? 0 : clamp((42 - humidityPct) / 42, 0, 1);
  const soilStress = soilMoistureM3m3 == null ? 0 : soilMoistureM3m3 < 0.1 ? 1 : soilMoistureM3m3 < 0.18 ? 0.55 : 0;
  const ndviStress = estimatedNdvi == null ? 0 : estimatedNdvi < 0.22 ? clamp((0.22 - estimatedNdvi) / 0.22, 0, 1) : estimatedNdvi < 0.35 ? 0.25 : 0;
  return Math.round(clamp(tempStress * 32 + humidityStress * 28 + soilStress * 25 + ndviStress * 15, 0, 100));
}

export async function fetchOpenMeteoSeries(
  latitude: number,
  longitude: number,
  pastDays = 7,
): Promise<{ current: CurrentConditions; hourly: HourlyPoint[]; estimatedNdvi: number | null }> {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", String(latitude));
  url.searchParams.set("longitude", String(longitude));
  url.searchParams.set("past_days", String(pastDays));
  url.searchParams.set("forecast_days", "1");
  url.searchParams.set("current", "temperature_2m,relative_humidity_2m,soil_moisture_0_to_7cm");
  url.searchParams.set("hourly", "temperature_2m,relative_humidity_2m,soil_moisture_0_to_7cm");
  url.searchParams.set("timezone", "auto");

  const response = await fetch(url.toString(), { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`Open-Meteo request failed (${response.status}).`);
  const payload = (await response.json()) as OpenMeteoPayload;
  const rawCurrent = payload.current;
  if (!rawCurrent || typeof rawCurrent.temperature_2m !== "number" || !rawCurrent.time) {
    throw new Error("Open-Meteo did not return current temperature for this location.");
  }
  const current: CurrentConditions = {
    time: rawCurrent.time,
    temperatureC: rawCurrent.temperature_2m,
    humidityPct: typeof rawCurrent.relative_humidity_2m === "number" ? rawCurrent.relative_humidity_2m : null,
    soilMoistureM3m3: typeof rawCurrent.soil_moisture_0_to_7cm === "number" ? rawCurrent.soil_moisture_0_to_7cm : null,
  };
  const estimatedNdvi = estimateNdviProxy(current.temperatureC, current.humidityPct, current.soilMoistureM3m3);
  const rawHourly = payload.hourly;
  const hourly: HourlyPoint[] = [];
  if (rawHourly?.time) {
    for (let index = 0; index < rawHourly.time.length; index += 1) {
      const temperature = rawHourly.temperature_2m?.[index];
      if (typeof temperature !== "number") continue;
      const humidity = rawHourly.relative_humidity_2m?.[index];
      const soil = rawHourly.soil_moisture_0_to_7cm?.[index];
      hourly.push({
        time: rawHourly.time[index]!,
        temperatureC: temperature,
        humidityPct: typeof humidity === "number" ? humidity : null,
        soilMoistureM3m3: typeof soil === "number" ? soil : null,
        risk: cropStressRisk(temperature, typeof humidity === "number" ? humidity : null, typeof soil === "number" ? soil : null, estimatedNdvi),
      });
    }
  }
  return { current, hourly, estimatedNdvi };
}

export type OpenWeatherCurrent = { temperatureC: number; humidityPct: number; description: string };

export async function fetchOpenWeatherCurrent(
  latitude: number,
  longitude: number,
  apiKey: string,
): Promise<OpenWeatherCurrent | null> {
  if (!apiKey.trim()) return null;
  const url = new URL("https://api.openweathermap.org/data/2.5/weather");
  url.searchParams.set("lat", String(latitude));
  url.searchParams.set("lon", String(longitude));
  url.searchParams.set("units", "metric");
  url.searchParams.set("appid", apiKey);
  const response = await fetch(url.toString(), { headers: { Accept: "application/json" } });
  if (!response.ok) return null;
  const payload = (await response.json()) as { main?: { temp?: number; humidity?: number }; weather?: { description?: string }[] };
  if (typeof payload.main?.temp !== "number" || typeof payload.main.humidity !== "number") return null;
  return {
    temperatureC: payload.main.temp,
    humidityPct: payload.main.humidity,
    description: payload.weather?.[0]?.description ?? "",
  };
}