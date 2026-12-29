/**
 * Pure hands-free driving logic for Troppi (automóviles y motocicletas):
 * - Colombian Spanish voice command recognition ("Hola, Troppi", "Troppi, detente",
 *   "Troppi, repite", "Troppi, termina la conversación").
 * - Sensitive operation safety guard while driving (blocks payments, purchases,
 *   deletions, and legal submissions without explicit manual confirmation when parked).
 * - Driving noise-suppression DSP presets for car cabin vs motorcycle helmet wind/engine.
 * - Bluetooth headset & vehicle audio system device classification.
 * - Honest declaration of capabilities that require native Android/iOS development
 *   (never simulated in web browsers).
 */

export type TroppiDrivingNoiseProfile = 'auto' | 'carro' | 'moto';

export type TroppiHandsFreeCommandType = 'wake' | 'stop' | 'repeat' | 'end';

export interface TroppiHandsFreeCommandMatch {
  type: TroppiHandsFreeCommandType;
  /** Optional inline question spoken immediately after "Hola, Troppi ..." */
  trailingUtterance: string;
  matchedPhrase: string;
}

export interface DrivingAudioDspPreset {
  profile: 'carro' | 'moto';
  /** High-pass cutoff frequency (Hz) to attenuate engine rumble and helmet wind */
  highPassHz: number;
  /** Gentle high-shelf attenuation for wind hiss in motorcycle helmets */
  lowPassHz: number;
  /** Local RMS threshold for voice barge-in while Troppi is speaking */
  bargeInRmsThreshold: number;
  /** Noise gate floor below which low-level engine hum is dampened during silence */
  noiseGateRmsFloor: number;
  label: string;
}

export interface AudioDeviceClassification {
  kind: 'vehicle_audio' | 'bluetooth_headset' | 'wired_headset' | 'device_default';
  label: string;
  inputDeviceId?: string;
  outputDeviceId?: string;
  supportsSinkRouting: boolean;
}

export interface NativePendingCapabilityItem {
  id: string;
  title: string;
  reason: string;
}

/**
 * Capabilities that CANNOT be honestly provided by a web browser/PWA due to
 * Android, iOS, and browser security/OS restrictions and are explicitly marked
 * as pending native mobile development (never faked or simulated).
 */
export const TROPPI_HANDS_FREE_NATIVE_PENDING: readonly NativePendingCapabilityItem[] = [
  {
    id: 'background_hotword',
    title: 'Activación "Hola, Troppi" con pantalla bloqueada o en segundo plano',
    reason:
      'Pendiente de app nativa (Android Foreground Service / iOS Siri Shortcuts): los navegadores bloquean el micrófono al apagar la pantalla o cambiar de pestaña por privacidad.',
  },
  {
    id: 'carplay_android_auto',
    title: 'Proyección nativa en tablero (Android Auto / Apple CarPlay)',
    reason:
      'Pendiente de integración nativa con Android for Cars App Library y Apple CarPlay Audio/Navigation Entitlements.',
  },
  {
    id: 'os_bluetooth_sco_focus',
    title: 'Control exclusivo de foco de audio Bluetooth SCO del sistema operativo',
    reason:
      'Pendiente de app nativa: en navegador el audio Bluetooth/vehicular usa el perfil activo asignado por Android/iOS.',
  },
] as const;

export const LOCAL_HANDS_FREE_PREFS_KEY = 'troppa_troppi_hands_free_prefs_v1';

export interface LocalHandsFreePrefs {
  enabled: boolean;
  wakeWordEnabled: boolean;
  noiseProfile: TroppiDrivingNoiseProfile;
}

export const DEFAULT_LOCAL_HANDS_FREE_PREFS: LocalHandsFreePrefs = {
  enabled: false,
  wakeWordEnabled: true,
  noiseProfile: 'auto',
};

export function readLocalHandsFreePrefs(): LocalHandsFreePrefs {
  if (typeof window === 'undefined') return { ...DEFAULT_LOCAL_HANDS_FREE_PREFS };
  try {
    const raw = window.localStorage.getItem(LOCAL_HANDS_FREE_PREFS_KEY);
    if (!raw) return { ...DEFAULT_LOCAL_HANDS_FREE_PREFS };
    const parsed = JSON.parse(raw) as Partial<LocalHandsFreePrefs>;
    const noiseProfile: TroppiDrivingNoiseProfile =
      parsed.noiseProfile === 'carro' ||
      parsed.noiseProfile === 'moto' ||
      parsed.noiseProfile === 'auto'
        ? parsed.noiseProfile
        : 'auto';
    return {
      enabled: parsed.enabled === true,
      wakeWordEnabled: parsed.wakeWordEnabled !== false,
      noiseProfile,
    };
  } catch {
    return { ...DEFAULT_LOCAL_HANDS_FREE_PREFS };
  }
}

export function writeLocalHandsFreePrefs(prefs: LocalHandsFreePrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_HANDS_FREE_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Non-fatal storage restriction
  }
}

/**
 * Normalizes Spanish text for robust hands-free command matching across
 * Colombian accents and speech recognition punctuation variations.
 */
export function normalizeVoiceCommandText(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const TROPPI_NAME_TOKEN = '(?:troppi|tropi|troppy|tropy|troppa|tropa)';

const END_COMMAND_REGEX = new RegExp(
  `(?:^|\\s)(?:${TROPPI_NAME_TOKEN}\\s+(?:termina(?:r)?(?:\\s+la)?\\s+conversacion|termina(?:r)?|finaliza(?:r)?(?:\\s+la)?\\s+conversacion|cuelga|cerrar\\s+conversacion|apagate|hasta\\s+luego|chao)|(?:termina(?:r)?|finaliza(?:r)?)(?:\\s+la)?\\s+conversacion\\s+${TROPPI_NAME_TOKEN})(?:$|\\s)`
);

const STOP_COMMAND_REGEX = new RegExp(
  `(?:^|\\s)(?:${TROPPI_NAME_TOKEN}\\s+(?:detente|para|parate|silencio|callate|espera|pausa|basta)|(?:detente|para|silencio)\\s+${TROPPI_NAME_TOKEN})(?:$|\\s)`
);

const REPEAT_COMMAND_REGEX = new RegExp(
  `(?:^|\\s)(?:${TROPPI_NAME_TOKEN}\\s+(?:repite(?:lo|me|lo\\s+por\\s+favor)?|vuelve\\s+a\\s+(?:decir(?:lo)?|repetir(?:lo)?)|otra\\s+vez|no\\s+te\\s+escuche)|repite(?:lo)?\\s+${TROPPI_NAME_TOKEN})(?:$|\\s)`
);

const WAKE_COMMAND_REGEX = new RegExp(
  `(?:^|\\s)(?:hola|oye|ey|hey|buenas)\\s+${TROPPI_NAME_TOKEN}(?:\\s+(.*))?$`
);

/**
 * Detects explicit hands-free driving voice commands with strict precedence:
 * end > stop > repeat > wake.
 */
export function detectTroppiHandsFreeCommand(
  transcript: string
): TroppiHandsFreeCommandMatch | null {
  const normalized = normalizeVoiceCommandText(transcript);
  if (!normalized || normalized.length > 220) return null;

  const endMatch = normalized.match(END_COMMAND_REGEX);
  if (endMatch) {
    return {
      type: 'end',
      trailingUtterance: '',
      matchedPhrase: endMatch[0].trim(),
    };
  }

  const stopMatch = normalized.match(STOP_COMMAND_REGEX);
  if (stopMatch) {
    return {
      type: 'stop',
      trailingUtterance: '',
      matchedPhrase: stopMatch[0].trim(),
    };
  }

  const repeatMatch = normalized.match(REPEAT_COMMAND_REGEX);
  if (repeatMatch) {
    return {
      type: 'repeat',
      trailingUtterance: '',
      matchedPhrase: repeatMatch[0].trim(),
    };
  }

  const wakeMatch = normalized.match(WAKE_COMMAND_REGEX);
  if (wakeMatch) {
    return {
      type: 'wake',
      trailingUtterance: (wakeMatch[1] || '').trim(),
      matchedPhrase: wakeMatch[0].trim(),
    };
  }

  return null;
}

/**
 * Resolves the active Web Audio DSP preset for car cabins vs motorcycle helmets
 * so low-frequency engine rumble and wind gusts don't degrade ASR or trigger false barge-ins.
 */
export function resolveDrivingAudioDspPreset(
  noiseProfile: TroppiDrivingNoiseProfile,
  activeVehicleType?: 'carro' | 'moto'
): DrivingAudioDspPreset {
  const effective: 'carro' | 'moto' =
    noiseProfile === 'moto'
      ? 'moto'
      : noiseProfile === 'carro'
        ? 'carro'
        : activeVehicleType === 'moto'
          ? 'moto'
          : 'carro';

  if (effective === 'moto') {
    return {
      profile: 'moto',
      highPassHz: 220,
      lowPassHz: 5200,
      bargeInRmsThreshold: 0.135,
      noiseGateRmsFloor: 0.018,
      label: 'Moto (filtro viento y motor)',
    };
  }

  return {
    profile: 'carro',
    highPassHz: 135,
    lowPassHz: 6500,
    bargeInRmsThreshold: 0.095,
    noiseGateRmsFloor: 0.012,
    label: 'Carro (filtro cabina y motor)',
  };
}

const SENSITIVE_DRIVING_PATTERNS: Array<{ reason: string; regex: RegExp }> = [
  {
    reason: 'pagos o compras',
    regex:
      /\b(paga(?:r|me)?|compra(?:r|me)?|cobra(?:r)?|transfiere|transferir|checkout|one\s*pay|renueva(?:me)?\s+(?:y\s+)?paga|pagar\s+(?:el\s+)?(?:soat|multa|comparendo|impuesto|poliza|seguro))\b/,
  },
  {
    reason: 'eliminación de vehículos, documentos o cuenta',
    regex:
      /\b(elimina(?:r)?|borra(?:r)?|quita(?:r)?)\s+(?:mi\s+|el\s+|la\s+|los\s+|las\s+)?(vehiculo|carro|moto|garaje|cuenta|documento|historial|poliza|reporte|pdf|conversacion)\b/,
  },
  {
    reason: 'radicación o envío formal ante autoridades',
    regex:
      /\b(radica(?:r)?|envia(?:r)?\s+oficialmente|presenta(?:r)?\s+ante\s+(?:la\s+)?(?:secretaria|transito|movilidad)|firma(?:r)?\s+y\s+radica(?:r)?)\b/,
  },
];

/**
 * Safety guard preventing payments, purchases, deletions, or sensitive legal
 * submissions while the user is in hands-free driving mode.
 */
export function evaluateDrivingSensitiveActionGuard(
  utterance: string
): { blocked: boolean; category?: string; safeSpokenReply?: string } {
  const normalized = normalizeVoiceCommandText(utterance);
  if (!normalized) return { blocked: false };

  for (const rule of SENSITIVE_DRIVING_PATTERNS) {
    if (rule.regex.test(normalized)) {
      return {
        blocked: true,
        category: rule.reason,
        safeSpokenReply: `Por tu seguridad mientras conduces, no puedo ejecutar ${rule.reason} en modo manos libres. Cuando estés parqueado en un lugar seguro, podrás confirmarlo manualmente en Troppa.`,
      };
    }
  }

  return { blocked: false };
}

const VEHICLE_AUDIO_KEYWORDS =
  /\b(carplay|android\s*auto|car\s*audio|hands[\s-]*free\s*car|sync|uconnect|mazda|toyota|chevrolet|renault|kia|hyundai|nissan|ford|volkswagen|bmw|mercedes|audi|subaru|suzuki|honda\s*hft|my\s*link|media\s*nav|automovil|vehiculo)\b/i;

const BLUETOOTH_HEADSET_KEYWORDS =
  /\b(bluetooth|bt\b|cardo|sena|intercom|intercomunicador|airpods|galaxy\s*buds|freebuds|earbuds|headset|hands[\s-]*free|hfp|a2dp|audifonos|auriculares|jbl|sony\s*wh|sony\s*wf|bose|jabra|plantronics|skullcandy)\b/i;

const WIRED_HEADSET_KEYWORDS = /\b(headphone|earphone|wired|usb\s*audio|aux|jack|manos\s*libres)\b/i;

/**
 * Inspects browser-enumerated audio devices (only labeled after user grants mic permission)
 * to identify Bluetooth headsets, motorcycle intercoms, or vehicle audio systems.
 */
export function classifyAudioDevices(
  devices: ReadonlyArray<{ kind: string; deviceId: string; label: string }>,
  supportsSinkRouting = false
): AudioDeviceClassification {
  const audioInputs = devices.filter((d) => d.kind === 'audioinput' && d.label.trim().length > 0);
  const audioOutputs = devices.filter((d) => d.kind === 'audiooutput' && d.label.trim().length > 0);
  const combined = [...audioInputs, ...audioOutputs];

  const matchByPattern = (pattern: RegExp) =>
    combined.find((d) => pattern.test(d.label));

  const vehicleMatch = matchByPattern(VEHICLE_AUDIO_KEYWORDS);
  if (vehicleMatch) {
    const out = audioOutputs.find((d) => VEHICLE_AUDIO_KEYWORDS.test(d.label));
    const inp = audioInputs.find((d) => VEHICLE_AUDIO_KEYWORDS.test(d.label));
    return {
      kind: 'vehicle_audio',
      label: `Audio del vehículo (${vehicleMatch.label.slice(0, 32)})`,
      inputDeviceId: inp?.deviceId,
      outputDeviceId: out?.deviceId,
      supportsSinkRouting,
    };
  }

  const btMatch = matchByPattern(BLUETOOTH_HEADSET_KEYWORDS);
  if (btMatch) {
    const out = audioOutputs.find((d) => BLUETOOTH_HEADSET_KEYWORDS.test(d.label));
    const inp = audioInputs.find((d) => BLUETOOTH_HEADSET_KEYWORDS.test(d.label));
    return {
      kind: 'bluetooth_headset',
      label: `Bluetooth (${btMatch.label.slice(0, 32)})`,
      inputDeviceId: inp?.deviceId,
      outputDeviceId: out?.deviceId,
      supportsSinkRouting,
    };
  }

  const wiredMatch = matchByPattern(WIRED_HEADSET_KEYWORDS);
  if (wiredMatch) {
    return {
      kind: 'wired_headset',
      label: `Audífonos (${wiredMatch.label.slice(0, 32)})`,
      inputDeviceId: audioInputs.find((d) => WIRED_HEADSET_KEYWORDS.test(d.label))?.deviceId,
      outputDeviceId: audioOutputs.find((d) => WIRED_HEADSET_KEYWORDS.test(d.label))?.deviceId,
      supportsSinkRouting,
    };
  }

  return {
    kind: 'device_default',
    label: 'Audio del dispositivo',
    supportsSinkRouting,
  };
}

/**
 * Checks whether browser foreground SpeechRecognition is available for the
 * authorized "Hola, Troppi" wake-word standby mode (never faked when unavailable).
 */
export function isBrowserWakeWordStandbySupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as {
    SpeechRecognition?: unknown;
    webkitSpeechRecognition?: unknown;
  };
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}
