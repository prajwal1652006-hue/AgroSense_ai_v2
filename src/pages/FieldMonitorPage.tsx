import { useCallback, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { BarChart3, Droplets, Leaf, Loader2, LocateFixed, MapPin, Sprout, Thermometer } from "lucide-react";
import {
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import InsightsPage from "@/pages/InsightsPage";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  cropStressRisk,
  fetchOpenMeteoSeries,
  fetchOpenWeatherCurrent,
  geocodeAddress,
  type CurrentConditions,
  type HourlyPoint,
} from "@/lib/field-monitor-api";

function formatAxisTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric" });
}

function FieldConditionsPanel() {
  const { toast } = useToast();
  const openWeatherKey = import.meta.env.VITE_OPENWEATHER_API_KEY ?? "";
  const [addressInput, setAddressInput] = useState("");
  const [placeLabel, setPlaceLabel] = useState<string | null>(null);
  const [coords, setCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [current, setCurrent] = useState<CurrentConditions | null>(null);
  const [hourly, setHourly] = useState<HourlyPoint[]>([]);
  const [estimatedNdvi, setEstimatedNdvi] = useState<number | null>(null);
  const [openWeatherNote, setOpenWeatherNote] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [geoLoading, setGeoLoading] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);

  const loadForCoords = useCallback(async (lat: number, lon: number, label: string) => {
    setLoading(true);
    setOpenWeatherNote(null);
    try {
      const data = await fetchOpenMeteoSeries(lat, lon, 7);
      setCurrent(data.current);
      setHourly(data.hourly);
      setEstimatedNdvi(data.estimatedNdvi);
      setCoords({ lat, lon });
      setPlaceLabel(label);

      if (openWeatherKey) {
        try {
          const check = await fetchOpenWeatherCurrent(lat, lon, openWeatherKey);
          setOpenWeatherNote(check
            ? `Optional OpenWeather check: ${check.description}, ${check.temperatureC.toFixed(1)}°C, ${check.humidityPct}% RH`
            : "Optional OpenWeather check unavailable; Open-Meteo data is still shown.");
        } catch {
          setOpenWeatherNote("Optional OpenWeather check unavailable; Open-Meteo data is still shown.");
        }
      }
    } catch (error) {
      toast({
        title: "Could not load field data",
        description: error instanceof Error ? error.message : "Check the connection and try again.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }, [openWeatherKey, toast]);

  const onSearchAddress = async () => {
    const query = addressInput.trim();
    if (!query) {
      toast({ title: "Enter a place", description: "Type a city, address, or place name to search.", variant: "destructive" });
      return;
    }
    setSearchLoading(true);
    try {
      const hit = await geocodeAddress(query);
      if (!hit) {
        toast({ title: "Address not found", description: "Try a city, region, or more specific place name.", variant: "destructive" });
        return;
      }
      const label = [hit.name, hit.admin1, hit.country].filter(Boolean).join(", ");
      await loadForCoords(hit.latitude, hit.longitude, label);
    } catch (error) {
      toast({ title: "Address search failed", description: error instanceof Error ? error.message : "Check the connection and try again.", variant: "destructive" });
    } finally {
      setSearchLoading(false);
    }
  };

  const onUseLocation = () => {
    if (!navigator.geolocation) {
      toast({ title: "Location unavailable", description: "This browser does not provide geolocation.", variant: "destructive" });
      return;
    }
    setGeoLoading(true);
    navigator.geolocation.getCurrentPosition(
      async ({ coords: position }) => {
        try {
          await loadForCoords(position.latitude, position.longitude, "Current location");
        } finally {
          setGeoLoading(false);
        }
      },
      (error) => {
        setGeoLoading(false);
        const description = error.code === error.PERMISSION_DENIED
          ? "Allow location access in your browser, or search for a place."
          : error.code === error.TIMEOUT
            ? "Location lookup timed out. Try again or search for a place."
            : "Could not read your location. Try an address search instead.";
        toast({ title: "Could not get your location", description, variant: "destructive" });
      },
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 300_000 },
    );
  };

  const chartRows = useMemo(() => {
    const everyThreeHours = hourly.filter((_, index) => index % 3 === 0 || index === hourly.length - 1);
    return everyThreeHours.map((point) => ({
      ...point,
      label: formatAxisTime(point.time),
      soilPercent: point.soilMoistureM3m3 == null ? null : point.soilMoistureM3m3 * 100,
    }));
  }, [hourly]);

  const currentRisk = current
    ? cropStressRisk(current.temperatureC, current.humidityPct, current.soilMoistureM3m3, estimatedNdvi)
    : null;
  const searchBusy = loading || geoLoading || searchLoading;

  return (
    <div className="space-y-8 py-6">
      <p className="max-w-3xl text-muted-foreground">
        Open-Meteo provides current and hourly temperature, humidity, and shallow soil moisture. Estimated NDVI is a weather-based proxy, not a satellite measurement. OpenWeather is an optional current-weather cross-check.
      </p>

      <Card className="glass-card border-border/60">
        <CardHeader className="pb-4">
          <CardTitle className="flex items-center gap-2 font-display text-lg"><MapPin className="h-5 w-5" />Location</CardTitle>
          <CardDescription>Use browser location or search for a place by name.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-2">
            <Label htmlFor="field-address">Address or place</Label>
            <Input
              id="field-address"
              placeholder="City, region, or address"
              value={addressInput}
              onChange={(event) => setAddressInput(event.target.value)}
              onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void onSearchAddress(); } }}
              disabled={searchBusy}
            />
          </div>
          <Button type="button" variant="secondary" onClick={() => void onSearchAddress()} disabled={searchBusy}>
            {searchLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Search
          </Button>
          <Button type="button" onClick={onUseLocation} disabled={searchBusy}>
            {geoLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />}
            <span className="ml-2">My location</span>
          </Button>
        </CardContent>
      </Card>

      {loading && <div className="flex justify-center py-12"><Loader2 className="h-9 w-9 animate-spin text-primary" /></div>}
      {!loading && !current && <p className="py-12 text-center text-muted-foreground">Search an address or use My location to load conditions.</p>}
      {!loading && current && coords && (
        <>
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">{placeLabel}</span>
            <span className="mx-2">·</span>{coords.lat.toFixed(4)}°, {coords.lon.toFixed(4)}°
          </p>
          {openWeatherNote && <p role="status" className="text-xs text-muted-foreground">{openWeatherNote}</p>}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <MetricCard icon={Thermometer} label="Temperature" value={`${current.temperatureC.toFixed(1)}°C`} sub={new Date(current.time).toLocaleString()} />
            <MetricCard icon={Droplets} label="Humidity" value={current.humidityPct == null ? "Unavailable" : `${Math.round(current.humidityPct)}%`} sub="Relative humidity" />
            <MetricCard icon={Leaf} label="Estimated NDVI proxy" value={estimatedNdvi == null ? "Unavailable" : estimatedNdvi.toFixed(3)} sub="Weather heuristic; not satellite-measured" />
            <MetricCard icon={Sprout} label="Soil moisture" value={current.soilMoistureM3m3 == null ? "Unavailable" : `${current.soilMoistureM3m3.toFixed(3)} m³/m³`} sub="Open-Meteo shallow soil estimate" />
          </div>

          {currentRisk != null && (
            <Card className="glass-card-elevated border-l-4 border-l-primary">
              <CardContent className="flex flex-wrap items-center gap-3 py-4">
                <span className="font-display font-semibold">Crop stress risk index (heuristic)</span>
                <span className="text-2xl font-bold tabular-nums text-primary">{currentRisk}</span>
                <span className="text-sm text-muted-foreground">/ 100</span>
              </CardContent>
            </Card>
          )}

          {chartRows.length > 0 ? (
            <div className="space-y-5">
              <ChartBlock title="Temperature" description="Hourly observations and short forecast (Open-Meteo)">
                <ResponsiveContainer width="100%" height={280}>
                  <LineChart data={chartRows} margin={{ top: 8, right: 12, bottom: 4, left: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border/50" />
                    <XAxis dataKey="label" minTickGap={38} interval="preserveStartEnd" tick={{ fontSize: 10 }} />
                    <YAxis unit="°C" tick={{ fontSize: 11 }} domain={["auto", "auto"]} />
                    <Tooltip />
                    <Line type="monotone" dataKey="temperatureC" name="Temperature °C" stroke="hsl(var(--primary))" dot={false} strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </ChartBlock>
              <ChartBlock title="Humidity" description="Hourly relative humidity">
                <ResponsiveContainer width="100%" height={280}>
                  <LineChart data={chartRows} margin={{ top: 8, right: 12, bottom: 4, left: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border/50" />
                    <XAxis dataKey="label" minTickGap={38} interval="preserveStartEnd" tick={{ fontSize: 10 }} />
                    <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Line type="monotone" dataKey="humidityPct" name="Humidity %" stroke="#38bdf8" dot={false} strokeWidth={2} connectNulls={false} />
                  </LineChart>
                </ResponsiveContainer>
              </ChartBlock>
              <ChartBlock title="Soil moisture" description="Open-Meteo shallow soil moisture, where available">
                <ResponsiveContainer width="100%" height={280}>
                  <LineChart data={chartRows} margin={{ top: 8, right: 12, bottom: 4, left: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border/50" />
                    <XAxis dataKey="label" minTickGap={38} interval="preserveStartEnd" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Line type="monotone" dataKey="soilMoistureM3m3" name="Soil moisture m³/m³" stroke="#34d399" dot={false} strokeWidth={2} connectNulls={false} />
                  </LineChart>
                </ResponsiveContainer>
              </ChartBlock>
              <ChartBlock title="Temperature, humidity, and estimated risk" description="Risk is a heuristic derived from the available weather and soil signals">
                <ResponsiveContainer width="100%" height={320}>
                  <ComposedChart data={chartRows} margin={{ top: 8, right: 18, bottom: 4, left: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-border/50" />
                    <XAxis dataKey="label" minTickGap={38} interval="preserveStartEnd" tick={{ fontSize: 10 }} />
                    <YAxis yAxisId="left" tick={{ fontSize: 11 }} />
                    <YAxis yAxisId="right" orientation="right" domain={[0, 100]} tick={{ fontSize: 11 }} />
                    <Tooltip /><Legend />
                    <Line yAxisId="left" type="monotone" dataKey="temperatureC" name="Temperature °C" stroke="hsl(var(--primary))" dot={false} />
                    <Line yAxisId="right" type="monotone" dataKey="humidityPct" name="Humidity %" stroke="#38bdf8" dot={false} connectNulls={false} />
                    <Line yAxisId="right" type="monotone" dataKey="risk" name="Estimated risk" stroke="#f97316" dot={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              </ChartBlock>
            </div>
          ) : (
            <p role="status" className="text-sm text-muted-foreground">Current conditions loaded, but hourly chart data is unavailable for this location.</p>
          )}
        </>
      )}
    </div>
  );
}

export default function FieldMonitorPage() {
  return <div className="mx-auto max-w-6xl space-y-6 px-6 py-8">
    <motion.header initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
      <h1 className="mb-2 flex items-center gap-2 text-3xl font-display font-bold"><BarChart3 className="h-8 w-8 text-primary" />Field monitor</h1>
      <p className="text-muted-foreground">Review field conditions and crop insights in one place.</p>
    </motion.header>
    <Tabs defaultValue="conditions" className="w-full">
      <TabsList><TabsTrigger value="conditions">Field conditions</TabsTrigger><TabsTrigger value="insights">Insights</TabsTrigger></TabsList>
      <TabsContent value="conditions"><FieldConditionsPanel /></TabsContent>
      <TabsContent value="insights"><InsightsPage /></TabsContent>
    </Tabs>
  </div>;
}

function MetricCard({ icon: Icon, label, value, sub }: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  sub: string;
}) {
  return (
    <Card className="glass-card-elevated">
      <CardContent className="pt-6">
        <Icon className="mb-2 h-5 w-5 text-primary" />
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className="mt-1 text-2xl font-display font-bold">{value}</p>
        <p className="mt-1 text-xs text-muted-foreground">{sub}</p>
      </CardContent>
    </Card>
  );
}

function ChartBlock({ title, description, children }: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="glass-card border-border/60">
      <CardHeader>
        <CardTitle className="font-display text-lg">{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="pt-0">{children}</CardContent>
    </Card>
  );
}
