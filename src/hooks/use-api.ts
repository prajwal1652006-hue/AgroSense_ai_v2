import { useState } from "react";
import { getApiBase } from "@/lib/api-base";

const DETECTION_ERROR_MESSAGE = "Leaf detection failed. Check the backend error and try again.";

export interface LeafClassResult {
  class_name: string;
  crop: string;
  disease: string;
  confidence: number;
  not_sure: boolean;
}

export interface PredictionResult {
  current: LeafClassResult;
  previous: LeafClassResult | null;
  changes: string[];
}

export function usePredict() {
  const [result, setResult] = useState<PredictionResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const predict = async (currentFile: File, previousFile?: File | null) => {
    setIsLoading(true);
    setError(null);
    setResult(null);
    try {
      const formData = new FormData();
      formData.append("image_current", currentFile, currentFile.name);
      if (previousFile) formData.append("image_previous", previousFile, previousFile.name);

      const response = await fetch(`${getApiBase()}/predict`, { method: "POST", body: formData });
      const rawText = await response.text();
      let data: Partial<PredictionResult> & { error?: string } = {};
      try {
        if (rawText) data = JSON.parse(rawText) as typeof data;
      } catch {
        throw new Error(response.ok ? "Invalid server response." : DETECTION_ERROR_MESSAGE);
      }
      if (!response.ok) throw new Error(data.error || `Leaf detection failed (${response.status}).`);
      const valid = (item: LeafClassResult | null | undefined) => item &&
        typeof item.crop === "string" && typeof item.disease === "string" &&
        typeof item.confidence === "number" && typeof item.not_sure === "boolean";
      if (!valid(data.current) || (data.previous !== null && data.previous !== undefined && !valid(data.previous)) || !Array.isArray(data.changes)) {
        throw new Error("Backend returned an incomplete leaf classification.");
      }
      const parsed = data as PredictionResult;
      setResult(parsed);
      return parsed;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : DETECTION_ERROR_MESSAGE;
      setError(message);
      throw err instanceof Error ? err : new Error(message);
    } finally {
      setIsLoading(false);
    }
  };

  const reset = () => {
    setResult(null);
    setError(null);
  };

  return { predict, result, isLoading, error, reset };
}

export interface HistoryItem {
  id: string;
  disease: string;
  confidence: number;
  image_url: string;
  date: string;
  treatment?: string;
}

export function useHistory() {
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchHistory = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch(`${getApiBase()}/history`);
      if (!res.ok) throw new Error("Failed to fetch history");
      const data = await res.json();
      setHistory(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setIsLoading(false);
    }
  };

  const clearHistory = async () => {
    setIsClearing(true);
    setError(null);
    try {
      const res = await fetch(`${getApiBase()}/history`, { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to clear history");
      setHistory([]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      throw err;
    } finally {
      setIsClearing(false);
    }
  };

  return { history, fetchHistory, clearHistory, isLoading, isClearing, error };
}

export interface CorrelationPoint {
  date: string;
  temperature: number;
  humidity: number;
  risk: number;
}

export interface AgriDataPoint {
  date: string;
  temperature: number;
  humidity: number;
  soil_moisture: number;
  ndvi: number;
  risk: number;
}

export interface AgriDataResponse {
  location: {
    latitude: number;
    longitude: number;
    place: string;
  };
  current: {
    temperature: number;
    humidity: number;
    soil_moisture: number;
    ndvi: number;
    risk: number;
  };
  history: AgriDataPoint[];
  correlation: CorrelationPoint[];
}

/** Live Open-Meteo conditions at lat/lon (same source as Insights “current”). */
export interface WeatherCurrentResponse {
  location: { latitude: number; longitude: number; place: string };
  temperature: number;
  humidity: number;
  soil_moisture: number;
  ndvi: number;
  risk: number;
}

export async function fetchWeatherCurrent(latitude: number, longitude: number): Promise<WeatherCurrentResponse> {
  const res = await fetch(`${getApiBase()}/weather/current?lat=${latitude}&lon=${longitude}`);
  let payload: Record<string, unknown> = {};
  try {
    payload = (await res.json()) as Record<string, unknown>;
  } catch {
    if (!res.ok) throw new Error(`Weather request failed (${res.status}).`);
  }
  if (!res.ok) {
    const msg = typeof payload.error === "string" ? payload.error : `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return payload as unknown as WeatherCurrentResponse;
}

export function useAgriData() {
  const [data, setData] = useState<AgriDataResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchAgriData = async (latitude: number, longitude: number) => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch(`${getApiBase()}/data?lat=${latitude}&lon=${longitude}`);
      let payload: Record<string, unknown> = {};
      try {
        payload = (await res.json()) as Record<string, unknown>;
      } catch {
        if (!res.ok) throw new Error(`Weather request failed (${res.status}). Is the backend running on port 5000?`);
      }
      if (!res.ok) {
        const msg = typeof payload.error === "string" ? payload.error : `Request failed (${res.status})`;
        throw new Error(msg);
      }
      const parsed = payload as unknown as AgriDataResponse;
      setData(parsed);
      return parsed;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  return { data, fetchAgriData, isLoading, error };
}
