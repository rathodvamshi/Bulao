export type GeoJSONPosition = [longitude: number, latitude: number];

export type GeoJSONBoundary =
  | { type: "Polygon"; coordinates: GeoJSONPosition[][] }
  | { type: "MultiPolygon"; coordinates: GeoJSONPosition[][][] }
  | { type: "LineString"; coordinates: GeoJSONPosition[] }
  | { type: "MultiLineString"; coordinates: GeoJSONPosition[][] };
