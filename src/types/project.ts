export type ProjectProjection = 'mercator' | 'geodesic';
/** Where a project's places are: decides the address, route and elevation services it uses. */
export type ProjectRegion = 'france' | 'world';

export interface ViewData {
  topPanelOpen: boolean;
  sidePanelOpen: boolean;
  pdfPanelOpen?: boolean;
  pdfPanelWidth?: number;
  pdfCurrentPage?: number;
  pdfZoomLevel?: number;
  pdfScrollPosition?: { x: number; y: number };
  mapView?: {
    lat: number;
    lon: number;
    zoom: number;
  };
}

export interface ProjectData {
  id?: string;
  name: string;
  data: ProjectLayerData;
  projection?: ProjectProjection;
  region?: ProjectRegion;
  viewData?: ViewData;
  imageMapEnabled?: boolean;
  pdfData?: string; // Base64 encoded PDF data
  pdfName?: string; // Original PDF filename
  pdfPassword?: string; // Password for encrypted PDFs
  createdAt?: number;
  updatedAt?: number;
}

export interface ProjectLayerData {
  elementGroups?: ElementGroup[];
  routes?: RouteElement[];
  images?: ImageElement[];
  circles: CircleElement[];
  lineSegments: LineSegmentElement[];
  points: PointElement[];
  polygons: PolygonElement[];
  notes: NoteElement[];
  savedCoordinates?: LegacyCoordinate[];
}

export interface ElementGroup {
  id: string;
  name: string;
  /** Stable ordering for mixed element types inside the group. */
  memberOrder?: string[];
}

export interface CircleElement {
  groupId?: string;
  listOrder?: number; // Manual order within the sidebar category
  id: string;
  name: string;
  center: { lat: number; lon: number };
  radius: number;
  color?: string;
  noteId?: string; // ID of the linked note (one-to-one)
  createdAt?: number;
}

export interface LineSegmentElement {
  groupId?: string;
  listOrder?: number; // Manual order within the sidebar category
  id: string;
  name: string;
  center: { lat: number; lon: number };
  endpoint?: { lat: number; lon: number };
  mode: 'coordinate' | 'azimuth' | 'intersection' | 'parallel';
  distance?: number;
  azimuth?: number;
  angleFrom?: { lineId: string; degrees: number };
  intersectionPoint?: { lat: number; lon: number };
  intersectionDistance?: number;
  intersectionExtension?: number; // Kilometers beyond the intersection point
  longitude?: number;
  color?: string;
  noteId?: string; // ID of the linked note (one-to-one)
  createdAt?: number;
  // Point references: IDs of points that are on this line
  startPointId?: string; // ID of the point at the start position
  endPointId?: string; // ID of the point at the end position
  pointsOnLine?: string[]; // IDs of points that lie on this line (excluding start/end)
}

export interface PointElement {
  groupId?: string;
  listOrder?: number; // Manual order within the sidebar category
  id: string;
  name: string;
  coordinates: { lat: number; lon: number };
  elevation?: number;
  // Recorded only for generated points; ordinary coordinate points remain fixed.
  construction?: { lineId: string; distanceKm?: number; fraction?: number; fromEnd?: boolean };
  color?: string;
  noteId?: string; // ID of the linked note (one-to-one)
  createdAt?: number;
  // Line reference: ID of the line that contains this point (bidirectional relationship: 1 point => 0 or 1 line)
  lineId?: string; // ID of line where this point appears in pointsOnLine, startPointId, or endPointId
  // Polygon references: IDs of polygons that use this point (bidirectional relationship: 1 point => 0 or many polygons)
  polygonIds?: string[]; // IDs of polygons where this point appears in pointIds array
}

export interface PolygonElement {
  groupId?: string;
  listOrder?: number; // Manual order within the sidebar category
  id: string;
  name: string;
  pointIds: string[]; // Array of PointElement IDs (minimum 3) - bidirectional relationship with PointElement.polygonIds
  color?: string;
  noteId?: string; // ID of the linked note (one-to-one)
  createdAt?: number;
}

export interface NoteElement {
  groupId?: string;
  listOrder?: number; // Manual order within the sidebar category
  id: string;
  title: string;
  content: string;
  linkedElementType?: ElementType;
  linkedElementId?: string;
  createdAt?: number;
  updatedAt?: number;
}

export type ElementType = 'image' | 'route' | 'circle' | 'lineSegment' | 'point' | 'polygon';
// Notes can be hidden too, but are not drawing elements a note could be linked to.
export type VisibilityElementType = ElementType | 'note';
export type DrawingElement =
  ImageElement | RouteElement | CircleElement | LineSegmentElement | PointElement | PolygonElement;

export interface LegacyCoordinate {
  id: string;
  name: string;
  lat: number;
  lon: number;
  timestamp?: number;
}

export type LayerImportData = Omit<ProjectLayerData, 'polygons' | 'notes'> & {
  polygons?: Array<PolygonElement | LegacyPolygon>;
  notes?: NoteElement[];
  savedCoordinates?: LegacyCoordinate[];
};

export interface LegacyPolygon extends Omit<PolygonElement, 'pointIds'> {
  points: Array<{ lat: number; lon: number }>;
  pointIds?: undefined;
}

/** IGN geometry is WGS84 [longitude, latitude], distance in meters, duration in seconds. */
export interface RouteData {
  coordinates: [number, number][];
  distance: number;
  duration: number;
  profile: 'pedestrian' | 'car';
  optimization: 'shortest' | 'fastest';
}

export interface RouteElement extends RouteData {
  groupId?: string;
  id: string;
  name: string;
  start: { lat: number; lon: number };
  end: { lat: number; lon: number };
  intermediates?: Array<{ lat: number; lon: number }>;
  color?: string;
  noteId?: string;
  createdAt?: number;
  listOrder?: number;
}

/** Image placement in the map plane; dimensions are EPSG:3857 map units. */
export interface ImageElement {
  id: string;
  name: string;
  assetId: string;
  center: { lat: number; lon: number };
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  keepAspectRatio: boolean;
  /** Rotation pivot in image fractions from its top-left corner; can lie outside the image. */
  pivot?: { x: number; y: number };
  /** Existing point used as a fixed map pivot; local pivot remains a fallback. */
  pivotPointId?: string;
  /** Physical paper size in metres, known for PDF pages; lets the image be set to a map scale. */
  paper?: { width: number; height: number };
  groupId?: string;
  listOrder?: number;
  noteId?: string;
  color?: string;
  createdAt?: number;
}
