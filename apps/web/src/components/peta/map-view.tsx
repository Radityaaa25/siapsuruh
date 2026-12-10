"use client";

import { Icon } from "@siapsuruh/ui";
import type { GeoJSONSource, Map as MapLibreMap } from "maplibre-gl";
import { useCallback, useEffect, useRef, useState } from "react";
import "maplibre-gl/dist/maplibre-gl.css";
import { formatRupiah } from "@/lib/demo-data";
import type { Coord } from "@/lib/geo";
import { circlePolygon, fallbackPosition } from "@/lib/geo";
import { CATEGORY_ICONS } from "@/lib/job-meta";

const MAP_STYLE = "https://tiles.openfreemap.org/styles/liberty";

export type MapPoint = {
  id: string;
  lat: number;
  lng: number;
  price: number;
  category: string;
};

type MapViewProps = {
  points: MapPoint[];
  selectedId?: string;
  center: Coord;
  zoom: number;
  radiusM: number;
  recenterToken: number;
  autoFitRadius: boolean;
  onSelect: (id: string) => void;
  onLiveChange?: (live: boolean) => void;
};

type Position = { left: number; top: number };

export function MapView({
  points,
  selectedId,
  center,
  zoom,
  radiusM,
  recenterToken,
  autoFitRadius,
  onSelect,
  onLiveChange,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [live, setLive] = useState<boolean | null>(null);
  const [positions, setPositions] = useState<Record<string, Position>>({});
  const [me, setMe] = useState<Position | null>(null);

  const pointsRef = useRef(points);
  pointsRef.current = points;
  const centerRef = useRef(center);
  centerRef.current = center;
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onLiveChangeRef = useRef(onLiveChange);
  onLiveChangeRef.current = onLiveChange;

  const setLiveStatus = useCallback((value: boolean) => {
    setLive(value);
    onLiveChangeRef.current?.(value);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let map: MapLibreMap | undefined;
    let loadTimeout: ReturnType<typeof setTimeout> | undefined;
    let resizeObserver: ResizeObserver | undefined;

    (async () => {
      try {
        const maplibregl = await import("maplibre-gl");
        if (cancelled || !containerRef.current) return;

        maplibregl.setWorkerUrl(
          new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).toString(),
        );

        const initial = centerRef.current;
        map = new maplibregl.Map({
          container: containerRef.current,
          style: MAP_STYLE,
          center: [initial.lng, initial.lat],
          zoom: zoomRef.current,
          maxZoom: 18,
          dragRotate: false,
          pitchWithRotate: false,
          attributionControl: false,
        });
        mapRef.current = map;
        map.addControl(new maplibregl.AttributionControl({ compact: true }), "top-right");
        map.on("error", () => {});

        if (containerRef.current) {
          resizeObserver = new ResizeObserver(() => map?.resize());
          resizeObserver.observe(containerRef.current);
        }

        map.once("load", () => {
          if (cancelled) return;
          if (loadTimeout) clearTimeout(loadTimeout);
          map?.resize();
          setLiveStatus(true);
        });

        loadTimeout = setTimeout(() => {
          if (!cancelled && !map?.loaded()) setLiveStatus(false);
        }, 12_000);
      } catch {
        if (!cancelled) setLiveStatus(false);
      }
    })();

    return () => {
      cancelled = true;
      if (loadTimeout) clearTimeout(loadTimeout);
      resizeObserver?.disconnect();
      map?.remove();
      mapRef.current = null;
    };
  }, [setLiveStatus]);

  const updatePositions = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const next: Record<string, Position> = {};
    for (const point of pointsRef.current) {
      const projected = map.project([point.lng, point.lat]);
      next[point.id] = { left: projected.x, top: projected.y };
    }
    const meProjected = map.project([centerRef.current.lng, centerRef.current.lat]);
    setPositions(next);
    setMe({ left: meProjected.x, top: meProjected.y });
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || live !== true) return;
    updatePositions();
    let frame = 0;
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        updatePositions();
      });
    };
    map.on("move", schedule);
    map.on("zoom", schedule);
    map.on("resize", schedule);
    map.on("moveend", schedule);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      map.off("move", schedule);
      map.off("zoom", schedule);
      map.off("resize", schedule);
      map.off("moveend", schedule);
    };
  }, [live, updatePositions]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-project pins when data, selection, or center changes
  useEffect(() => {
    if (live === true) updatePositions();
  }, [live, updatePositions, points, selectedId, center]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: recenterToken triggers a re-fit
  useEffect(() => {
    const map = mapRef.current;
    if (!map || live !== true) return;
    const visible = radiusM > 0;
    const data = circlePolygon(center, Math.max(radiusM, 1));
    const source = map.getSource("radius") as GeoJSONSource | undefined;
    if (source) {
      source.setData(data);
      const visibility = visible ? "visible" : "none";
      if (map.getLayer("radius-fill")) {
        map.setLayoutProperty("radius-fill", "visibility", visibility);
      }
      if (map.getLayer("radius-line")) {
        map.setLayoutProperty("radius-line", "visibility", visibility);
      }
    } else if (visible) {
      map.addSource("radius", { type: "geojson", data });
      map.addLayer({
        id: "radius-fill",
        type: "fill",
        source: "radius",
        paint: { "fill-color": "#78a4cb", "fill-opacity": 0.12 },
      });
      map.addLayer({
        id: "radius-line",
        type: "line",
        source: "radius",
        paint: {
          "line-color": "#3f6f9a",
          "line-width": 1.5,
          "line-dasharray": [2, 2],
          "line-opacity": 0.7,
        },
      });
    }

    if (!autoFitRadius || !visible) return;
    let minLat = 90;
    let maxLat = -90;
    let minLng = 180;
    let maxLng = -180;
    const ring = data.features[0]?.geometry.coordinates[0] ?? [];
    for (const [lng, lat] of ring) {
      minLat = Math.min(minLat, lat);
      maxLat = Math.max(maxLat, lat);
      minLng = Math.min(minLng, lng);
      maxLng = Math.max(maxLng, lng);
    }
    map.fitBounds(
      [
        [minLng, minLat],
        [maxLng, maxLat],
      ],
      {
        padding: { top: 96, bottom: 176, left: 28, right: 28 },
        duration: 600,
        maxZoom: 15,
      },
    );
  }, [live, center, radiusM, autoFitRadius, recenterToken]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: recenterToken triggers a fly-to when there is no radius
  useEffect(() => {
    if (live !== true || radiusM > 0) return;
    const map = mapRef.current;
    if (!map) return;
    map.flyTo({ center: [center.lng, center.lat], zoom, duration: 700 });
  }, [live, center, zoom, radiusM, recenterToken]);

  const renderPin = (point: MapPoint, style: { left: number | string; top: number | string }) => {
    const active = selectedId === point.id;
    return (
      <button
        type="button"
        key={point.id}
        className={`map-pin${active ? " map-pin--primary is-active" : ""}`}
        style={style}
        aria-label={`Tugas ${formatRupiah(point.price)}`}
        aria-pressed={active}
        onClick={() => onSelectRef.current(point.id)}
      >
        {active ? (
          <Icon name={CATEGORY_ICONS[point.category] ?? "package"} className="icon--sm" />
        ) : null}
        {formatRupiah(point.price)}
      </button>
    );
  };

  const mePin = (style: { left: number | string; top: number | string }) => (
    <span className="map-pin map-pin--me" style={style} role="img" aria-label="Lokasi kamu">
      <Icon name="navigation" className="icon--sm" />
    </span>
  );

  return (
    <>
      <div
        ref={containerRef}
        className={`map-canvas${live === false ? " is-hidden" : ""}`}
        aria-hidden={live === false}
      />
      {live === false ? (
        <div className="map-pins">
          {points.map((point) => renderPin(point, fallbackPosition(point)))}
          {mePin(fallbackPosition(center))}
        </div>
      ) : live === true ? (
        <div className="map-pins">
          {points.map((point) => {
            const position = positions[point.id];
            return position ? renderPin(point, position) : null;
          })}
          {me ? mePin(me) : null}
        </div>
      ) : null}
    </>
  );
}
