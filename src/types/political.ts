export type SuperappSection = 'inicio' | 'mapa' | 'calendario' | 'servicios' | 'perfil';

export type ServiceCategoryId =
  | 'electoral'
  | 'transparencia'
  | 'participacion'
  | 'territorio'
  | 'movilidad';

export type ServiceActionType =
  | 'modal_puesto'
  | 'modal_jurado'
  | 'modal_comparador'
  | 'modal_congreso'
  | 'modal_presupuesto'
  | 'modal_tramites'
  | 'modal_veeduria'
  | 'existing_mapa'
  | 'existing_pronostico'
  | 'existing_reportar'
  | 'existing_alertas'
  | 'existing_sos'
  | 'existing_pasaporte'
  | 'existing_vehiculo';

export interface SuperappService {
  id: string;
  title: string;
  shortTitle: string;
  description: string;
  category: ServiceCategoryId;
  categoryLabel: string;
  iconName:
    | 'vote'
    | 'shield'
    | 'scale'
    | 'landmark'
    | 'pieChart'
    | 'fileCheck'
    | 'megaphone'
    | 'map'
    | 'cloudRain'
    | 'bell'
    | 'siren'
    | 'compass'
    | 'bike';
  actionType: ServiceActionType;
  estimatedTime: string;
  entity: string;
  recommendedFor?: string[];
  defaultPinned?: boolean;
  keywords: string[];
}

export interface ElectionMilestone {
  id: string;
  title: string;
  shortTitle: string;
  dateIso: string;
  category: 'electoral' | 'censo' | 'jurados' | 'debates' | 'control';
  categoryLabel: string;
  entity: string;
  scope: 'Nacional' | 'Territorial';
  summary: string;
  requirements: string[];
  isMajorElection?: boolean;
}

export interface PoliticalNewsItem {
  id: string;
  title: string;
  summary: string;
  body: string[];
  category: 'electoral' | 'congreso' | 'territorial' | 'transparencia';
  categoryLabel: string;
  source: string;
  publishedAtLabel: string;
  readTimeMin: number;
  territory: string;
  keyFacts: string[];
}

export interface TerritoryElectoralIndicator {
  territoryKey: string;
  label: string;
  scope: 'Nacional' | 'Territorial';
  censoHabilitado: number;
  puestosVotacion: number;
  mesasActivas: number;
  participacionHistoricaPct: number;
  juradosRequeridos: number;
  reportesTransparencia: number;
  variacionCensoPct: number;
  budgetExecutionPct: number;
  updatedLabel: string;
  sectorBreakdown: Array<{
    sector: string;
    sharePct: number;
    amountBillionsCop: number;
  }>;
}

export interface LegislativeBill {
  id: string;
  code: string;
  title: string;
  topic: string;
  chamber: 'Senado' | 'Cámara de Representantes' | 'Congreso Pleno';
  stage: string;
  stageStep: number;
  totalSteps: number;
  summary: string;
  sponsor: string;
  supportCount: number;
  opposeCount: number;
}

export interface CandidateComparisonItem {
  id: string;
  axis: string;
  blocoLabel: string;
  headline: string;
  proposal: string;
  fiscalImpact: string;
  timeline: string;
}

export interface SuperappNotification {
  id: string;
  title: string;
  message: string;
  category: 'electoral' | 'clima' | 'ciudadania' | 'recordatorio';
  categoryLabel: string;
  createdAtLabel: string;
  read: boolean;
  priority: 'alta' | 'media' | 'normal';
  targetSection: SuperappSection;
  targetAction?: ServiceActionType;
}

export interface SavedPollingStation {
  documentLast4: string;
  department: string;
  municipality: string;
  locality: string;
  stationName: string;
  address: string;
  tableNumber: number;
  latitude: number;
  longitude: number;
  checkedAtIso: string;
}

export interface CitizenProfileState {
  displayName: string;
  roleLabel: string;
  territoryKey: string;
  pinnedServiceIds: string[];
  reminderEventIds: string[];
  bookmarkedNewsIds: string[];
  completedChecklistIds: string[];
  billVotes: Record<string, 'favor' | 'contra'>;
  savedPollingStation: SavedPollingStation | null;
  reducedMotion: boolean;
}

export interface CivicVeeduriaReport {
  id: string;
  category: 'irregularidad_electoral' | 'publicidad_indebida' | 'infraestructura_puesto' | 'transparencia_contrato';
  locality: string;
  description: string;
  anonymous: boolean;
  createdAt: string;
  status: 'radicado' | 'en_revision';
}

export interface GlobalSearchResult {
  id: string;
  kind: 'servicio' | 'evento' | 'novedad' | 'localidad' | 'proyecto' | 'estacion';
  kindLabel: string;
  title: string;
  subtitle: string;
  targetSection: SuperappSection;
  actionType?: ServiceActionType;
  refId?: string;
  score: number;
}
