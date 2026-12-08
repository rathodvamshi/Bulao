import React, { useRef, useEffect, useState, forwardRef, useImperativeHandle, useCallback, useMemo } from "react";
import { View, Text, Pressable, StyleSheet, StyleProp, ViewStyle, Platform, ActivityIndicator } from "react-native";
import { WebView } from "react-native-webview";
import type { GeoJSONBoundary } from "../../types/geojson";

export interface UniversalMapHandle {
  animateToCoordinate: (lat: number, lng: number, duration?: number) => void;
  animateToRegion: (region: { latitude: number; longitude: number; latitudeDelta?: number; longitudeDelta?: number }, duration?: number) => void;
}

export interface UniversalMapProps {
  latitude: number;
  longitude: number;
  locality?: string;
  onLocationSelect?: (lat: number, lng: number) => void;
  interactive?: boolean;
  tapToSelect?: boolean;
  selectOnMapMove?: boolean;
  showMarker?: boolean;
  showZoomControls?: boolean;
  androidLayerType?: "none" | "software" | "hardware";
  zoomLevel?: number;
  boundary?: GeoJSONBoundary | null;
  radiusKm?: number;
  fitRadiusToView?: boolean;
  controlsBottomOffset?: number;
  style?: StyleProp<ViewStyle>;
}

function isUsableCoord(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
}

export const UniversalMap = forwardRef<UniversalMapHandle, UniversalMapProps>(
  (
    {
      latitude,
      longitude,
      onLocationSelect,
      interactive = true,
      tapToSelect = true,
      selectOnMapMove = true,
      showMarker = false,
      showZoomControls = false,
      androidLayerType = "hardware",
      zoomLevel = 15,
      boundary = null,
      radiusKm,
      fitRadiusToView = false,
      controlsBottomOffset,
      style,
    },
    ref
  ) => {
    const webViewRef = useRef<WebView>(null);
    const initialLatRef = useRef(isUsableCoord(latitude, longitude) ? latitude : 17.385);
    const initialLngRef = useRef(isUsableCoord(latitude, longitude) ? longitude : 78.4867);
    const initialZoomRef = useRef(zoomLevel);
    const initialShowMarkerRef = useRef(showMarker);
    const initialRadiusKmRef = useRef(radiusKm);
    const initialFitRadiusRef = useRef(fitRadiusToView);

    const lastCoords = useRef({ lat: initialLatRef.current, lng: initialLngRef.current });
    const lastZoom = useRef(zoomLevel);
    const mapReady = useRef(false);
    const boundaryJson = JSON.stringify(boundary);
    const boundaryJsonRef = useRef(boundaryJson);
    boundaryJsonRef.current = boundaryJson;
    const latestStateRef = useRef({
      latitude,
      longitude,
      zoomLevel,
      showMarker,
      radiusKm: radiusKm ?? 0,
      fitRadiusToView,
    });
    latestStateRef.current = {
      latitude,
      longitude,
      zoomLevel,
      showMarker,
      radiusKm: radiusKm ?? 0,
      fitRadiusToView,
    };
    const [isMapLoaded, setIsMapLoaded] = useState(false);
    const [mapFailed, setMapFailed] = useState(false);
    const [reloadKey, setReloadKey] = useState(0);

    const syncDynamicOverlays = useCallback(() => {
      if (!mapReady.current) return;
      const current = latestStateRef.current;
      const lat = isUsableCoord(current.latitude, current.longitude) ? current.latitude : initialLatRef.current;
      const lng = isUsableCoord(current.latitude, current.longitude) ? current.longitude : initialLngRef.current;
      webViewRef.current?.injectJavaScript(
        `if(window.setMarkerState){window.setMarkerState(${Boolean(current.showMarker)}, ${lat}, ${lng});}` +
        `if(window.setRadiusState){window.setRadiusState(${current.radiusKm > 0 ? current.radiusKm : 0}, ${lat}, ${lng}, ${Boolean(current.fitRadiusToView)});}` +
        `if(window.setAreaBoundary){window.setAreaBoundary(${boundaryJsonRef.current});} true;`
      );
    }, []);

    useEffect(() => {
      syncDynamicOverlays();
    }, [syncDynamicOverlays, boundaryJson, showMarker, radiusKm, fitRadiusToView]);

    useImperativeHandle(ref, () => ({
      animateToCoordinate: (lat: number, lng: number) => {
        if (!isUsableCoord(lat, lng)) return;
        lastCoords.current = { lat, lng };
        webViewRef.current?.injectJavaScript(
          `if (window.updatePosition) { window.updatePosition(${lat}, ${lng}, true); } true;`
        );
      },
      animateToRegion: (region) => {
        if (!isUsableCoord(region.latitude, region.longitude)) return;
        lastCoords.current = { lat: region.latitude, lng: region.longitude };
        webViewRef.current?.injectJavaScript(
          `if (window.updatePosition) { window.updatePosition(${region.latitude}, ${region.longitude}, true); } true;`
        );
      },
    }));

    useEffect(() => {
      if (!mapReady.current || !isUsableCoord(latitude, longitude)) return;
      if (
        Math.abs(lastCoords.current.lat - latitude) > 0.0001 ||
        Math.abs(lastCoords.current.lng - longitude) > 0.0001 ||
        lastZoom.current !== zoomLevel
      ) {
        lastCoords.current = { lat: latitude, lng: longitude };
        lastZoom.current = zoomLevel;
        webViewRef.current?.injectJavaScript(
          `if (window.updatePosition) { window.updatePosition(${latitude}, ${longitude}, true, ${zoomLevel}); } true;`
        );
      }
    }, [latitude, longitude, zoomLevel]);

    const leafletHtml = useMemo(() => {
      const initialLat = initialLatRef.current;
      const initialLng = initialLngRef.current;
      const initialZoom = initialZoomRef.current;
      const initialMarker = initialShowMarkerRef.current;
      const initialRadius = initialRadiusKmRef.current;
      const initialFitRadius = initialFitRadiusRef.current;

      return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
        <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" crossorigin="" onerror="this.onerror=null;this.href='https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css';" />
        <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" crossorigin="" onerror="var s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js';s.onload=function(){if(window.initBulaoMap)window.initBulaoMap();};s.onerror=function(){if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(JSON.stringify({type:'mapError'}));};document.head.appendChild(s);"></script>
        <style>
          * {
            -webkit-tap-highlight-color: transparent;
            box-sizing: border-box;
            user-select: none;
            -webkit-user-select: none;
          }
          body, html, #map {
            margin: 0; padding: 0; height: 100%; width: 100%;
            background-color: #EBF2EE;
            overflow: hidden;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
          }
          .leaflet-control-attribution {
            font-size: 9px !important;
            background: rgba(255, 255, 255, 0.72) !important;
            color: #475569 !important;
            padding: 1px 5px !important;
            border-radius: 4px 0 0 0 !important;
          }
          .leaflet-container {
            background-color: #EBF2EE !important;
          }

          /* Custom Pulse Pin for Bulao */
          .bulao-pin-wrapper {
            position: relative;
            display: flex;
            align-items: center;
            justify-content: center;
          }
          .bulao-pin-pulse {
            position: absolute;
            width: 44px;
            height: 44px;
            background: rgba(7, 91, 67, 0.2);
            border-radius: 50%;
            animation: bulaoPulse 2s infinite ease-out;
          }
          .bulao-pin-dot {
            width: 22px;
            height: 22px;
            background: #075B43;
            border: 3px solid #FFFFFF;
            border-radius: 50%;
            box-shadow: 0 4px 12px rgba(7, 91, 67, 0.45);
            z-index: 2;
          }
          @keyframes bulaoPulse {
            0% { transform: scale(0.6); opacity: 0.8; }
            100% { transform: scale(1.6); opacity: 0; }
          }

          /* Modern On-Map Zoom Controls */
          .map-controls {
            position: absolute;
            right: 14px;
            bottom: ${controlsBottomOffset ?? (interactive ? 95 : 20)}px;
            z-index: 1000;
            display: flex;
            flex-direction: column;
            gap: 8px;
          }
          .map-btn {
            width: 40px;
            height: 40px;
            background: #FFFFFF;
            border-radius: 12px;
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
            border: 1px solid #E2E8F0;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 20px;
            font-weight: 700;
            color: #03402D;
            cursor: pointer;
          }
          .map-btn:active {
            background-color: #EDFBF3;
            transform: scale(0.95);
          }
        </style>
      </head>
      <body>
        <div id="map"></div>
        ${
          interactive && showZoomControls
            ? `
          <div class="map-controls">
            <div class="map-btn" onclick="map.zoomIn()">+</div>
            <div class="map-btn" onclick="map.zoomOut()">−</div>
          </div>
        `
            : ""
        }

        <script>
          function bootBulaoMap() {
          if (window.__bulaoMapInitialized) return;
          if (typeof L === 'undefined') return;
          window.__bulaoMapInitialized = true;
          var lat = ${initialLat};
          var lng = ${initialLng};
          var suppressMoveEvent = false;
          var shouldFitRadius = ${Boolean(initialFitRadius)};

          var map = L.map('map', {
            zoomControl: false,
            attributionControl: true,
            fadeAnimation: true,
            zoomAnimation: true,
            inertia: true,
            maxZoom: 19,
            minZoom: 4
          }).setView([lat, lng], ${initialZoom});
          map.attributionControl.setPrefix(false);
          window.map = map;

          var primaryTileUrl = ${JSON.stringify(process.env.EXPO_PUBLIC_MAP_TILE_URL || "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png")};
          var primaryLayer = L.tileLayer(primaryTileUrl, {
            subdomains: 'abcd',
            maxZoom: 19,
            attribution: '&copy; OpenStreetMap &copy; CARTO'
          });

          var fallbackLayer = L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/light_all/{z}/{x}/{y}{r}.png', {
            subdomains: 'abcd',
            maxZoom: 19,
            attribution: '&copy; OpenStreetMap &copy; CARTO'
          });

          primaryLayer.addTo(map);

          var hasFallenBack = false;
          primaryLayer.on('tileerror', function() {
            if (!hasFallenBack) {
              hasFallenBack = true;
              fallbackLayer.addTo(map);
            }
          });

          function forceMapResize() {
            if (map) {
              map.invalidateSize(true);
              if (shouldFitRadius && window.fitRadiusToView) window.fitRadiusToView();
            }
          }
          window.forceMapResize = forceMapResize;
          window.addEventListener('resize', forceMapResize);
          window.addEventListener('load', forceMapResize);
          setTimeout(forceMapResize, 60);
          setTimeout(forceMapResize, 250);
          setTimeout(forceMapResize, 700);
          setTimeout(forceMapResize, 1500);

          var customIcon = L.divIcon({
            className: 'bulao-pin-wrapper',
            html: '<div class="bulao-pin-pulse"></div><div class="bulao-pin-dot"></div>',
            iconSize: [44, 44],
            iconAnchor: [22, 22]
          });
          var marker = null;
          window.setMarkerState = function(visible, mLat, mLng) {
            if (visible) {
              if (!marker) {
                marker = L.marker([mLat, mLng], { icon: customIcon }).addTo(map);
              } else {
                marker.setLatLng([mLat, mLng]);
              }
            } else if (marker) {
              map.removeLayer(marker);
              marker = null;
            }
          };
          if (${Boolean(initialMarker)}) {
            window.setMarkerState(true, lat, lng);
          }

          var areaBoundaryLayer = null;
          window.setAreaBoundary = function(geometry) {
            if (areaBoundaryLayer) {
              map.removeLayer(areaBoundaryLayer);
              areaBoundaryLayer = null;
            }
            if (!geometry || !['Polygon', 'MultiPolygon', 'LineString', 'MultiLineString'].includes(geometry.type)) return;

            try {
              areaBoundaryLayer = L.geoJSON(geometry, {
                style: {
                  color: '#0D6549',
                  weight: 4,
                  opacity: 0.96,
                  fillColor: '#63B985',
                  fillOpacity: geometry.type === 'LineString' || geometry.type === 'MultiLineString' ? 0 : 0.18
                }
              }).addTo(map);
              var boundaryBounds = areaBoundaryLayer.getBounds();
              if (boundaryBounds.isValid()) {
                suppressMoveEvent = true;
                map.fitBounds(boundaryBounds, {
                  padding: [64, 64],
                  maxZoom: ${initialZoom},
                  animate: true
                });
              }
            } catch (error) {
              areaBoundaryLayer = null;
            }
          };

          window.radiusCircle = null;
          window.fitRadiusToView = function() {
            if (!window.radiusCircle) return;
            suppressMoveEvent = true;
            map.fitBounds(window.radiusCircle.getBounds(), {
              padding: [26, 26],
              maxZoom: 14,
              animate: false
            });
          };
          window.setRadiusState = function(km, rLat, rLng, fit) {
            shouldFitRadius = Boolean(fit);
            if (km && km > 0) {
              if (!window.radiusCircle) {
                window.radiusCircle = L.circle([rLat, rLng], {
                  color: '#075B43',
                  fillColor: '#075B43',
                  fillOpacity: 0.14,
                  weight: 2,
                  radius: km * 1000
                }).addTo(map);
              } else {
                window.radiusCircle.setLatLng([rLat, rLng]);
                window.radiusCircle.setRadius(km * 1000);
              }
              if (shouldFitRadius) window.fitRadiusToView();
            } else if (window.radiusCircle) {
              map.removeLayer(window.radiusCircle);
              window.radiusCircle = null;
            }
          };
          if (${initialRadius && initialRadius > 0 ? initialRadius : 0} > 0) {
            window.setRadiusState(${initialRadius && initialRadius > 0 ? initialRadius : 0}, lat, lng, ${Boolean(initialFitRadius)});
          }

          ${
            interactive
              ? `
            ${tapToSelect ? `
            map.on('click', function(e) {
              if (marker) marker.setLatLng(e.latlng);
              if (window.radiusCircle) window.radiusCircle.setLatLng(e.latlng);
              suppressMoveEvent = true;
              map.panTo(e.latlng, { animate: true, duration: 0.35 });
              if (window.ReactNativeWebView) {
                window.ReactNativeWebView.postMessage(JSON.stringify({
                  type: 'locationSelect',
                  latitude: e.latlng.lat,
                  longitude: e.latlng.lng
                }));
              }
            });
            ` : ""}

            var moveTimer = null;
            map.on('moveend', function() {
              if (suppressMoveEvent) {
                suppressMoveEvent = false;
                return;
              }
              clearTimeout(moveTimer);
              moveTimer = setTimeout(function() {
                var center = map.getCenter();
                if (window.ReactNativeWebView) {
                  window.ReactNativeWebView.postMessage(JSON.stringify({
                    type: 'mapMoved',
                    latitude: center.lat,
                    longitude: center.lng
                  }));
                }
              }, 180);
            });
          `
              : `
            map.dragging.disable();
            map.touchZoom.disable();
            map.doubleClickZoom.disable();
            map.scrollWheelZoom.disable();
          `
          }

          window.updatePosition = function(newLat, newLng, animated, requestedZoom) {
            var targetZoom = typeof requestedZoom === 'number' ? requestedZoom : (map.getZoom() || 15);
            var currentCenter = map.getCenter();
            var moved = Math.abs(currentCenter.lat - newLat) > 0.0001 || Math.abs(currentCenter.lng - newLng) > 0.0001 || map.getZoom() !== targetZoom;
            if (moved) {
              suppressMoveEvent = true;
              if (animated) {
                map.flyTo([newLat, newLng], targetZoom, {
                  duration: 0.65,
                  easeLinearity: 0.3
                });
              } else {
                map.setView([newLat, newLng], targetZoom);
              }
            }
            if (marker) marker.setLatLng([newLat, newLng]);
            if (window.radiusCircle) window.radiusCircle.setLatLng([newLat, newLng]);
          };

          setTimeout(function() {
            if (window.forceMapResize) window.forceMapResize();
            if (window.ReactNativeWebView) {
              window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'mapReady' }));
            }
          }, 200);
          }
          window.initBulaoMap = bootBulaoMap;
          if (typeof L !== 'undefined') {
            bootBulaoMap();
          } else {
            setTimeout(function() {
              if (typeof L !== 'undefined') bootBulaoMap();
              else if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'mapError' }));
            }, 6000);
          }
        </script>
      </body>
      </html>
    `;
    }, [interactive, tapToSelect, selectOnMapMove, showZoomControls, controlsBottomOffset]);

    return (
      <View style={[styles.container, style]}>
        <WebView
          key={reloadKey}
          ref={webViewRef}
          source={{ html: leafletHtml }}
          style={styles.webView}
          scrollEnabled={false}
          javaScriptEnabled={true}
          domStorageEnabled={true}
          overScrollMode="never"
          androidLayerType={Platform.OS === "android" ? androidLayerType : "none"}
          originWhitelist={["about:blank", "https://*"]}
          mixedContentMode="never"
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
          onError={() => {
            setMapFailed(true);
            setIsMapLoaded(true);
          }}
          onLoadEnd={() => {
            setIsMapLoaded(true);
            mapReady.current = true;
            webViewRef.current?.injectJavaScript("if (window.forceMapResize) { window.forceMapResize(); } true;");
            syncDynamicOverlays();
          }}
          onMessage={(event) => {
            try {
              const data = JSON.parse(event.nativeEvent.data);
              if (data.type === "mapReady") {
                setMapFailed(false);
                setIsMapLoaded(true);
                mapReady.current = true;
                syncDynamicOverlays();
              } else if (data.type === "mapError") {
                setMapFailed(true);
                setIsMapLoaded(true);
              } else if (
                (data.type === "locationSelect" || (selectOnMapMove && data.type === "mapMoved")) &&
                typeof onLocationSelect === "function"
              ) {
                onLocationSelect(data.latitude, data.longitude);
              }
            } catch {
              // Ignore non-json messages
            }
          }}
        />

        {!isMapLoaded && (
          <View style={styles.loadingOverlay} pointerEvents="none">
            <ActivityIndicator size="small" color="#075B43" />
          </View>
        )}
        {mapFailed && (
          <View style={styles.loadingOverlay}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Retry loading map"
              onPress={() => {
                setMapFailed(false);
                setIsMapLoaded(false);
                setReloadKey((k) => k + 1);
              }}
              style={{ backgroundColor: "#FFFFFF", paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: "#CBD5E1" }}
            >
              <Text style={{ fontSize: 13, fontWeight: "600", color: "#03402D" }}>
                Map unavailable — Tap to retry
              </Text>
            </Pressable>
          </View>
        )}
      </View>
    );
  }
);

UniversalMap.displayName = "UniversalMap";

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#EBF2EE",
  },
  webView: {
    flex: 1,
    backgroundColor: "transparent",
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(235, 242, 238, 0.7)",
    alignItems: "center",
    justifyContent: "center",
  },
});
