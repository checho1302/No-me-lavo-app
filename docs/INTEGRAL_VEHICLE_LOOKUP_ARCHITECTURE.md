# Arquitectura Técnica · Sistema de Consulta Vehicular Integral (No Me Lavo)

Este documento describe la arquitectura, esquemas de base de datos, contratos REST, medidas de seguridad (Ley 1581 de 2012), matriz de proveedores conectados vs pendientes y plan de pruebas del módulo de consulta vehicular integral implementado dentro de **No Me Lavo**.

---

## 1. Arquitectura General

El módulo funciona sobre el stack existente (**React + TypeScript + Vite + Express + Firebase Auth/Firestore**) sin modificar la identidad visual *Liquid Glass* ni eliminar funcionalidades operativas previas (mapa de lluvia, radar IDEAM/RainViewer, alertas SOS, Pasaporte Motero y Garaje Virtual).

```text
[React UI: IntegralVehicleLookupModule]
   │  Authorization: Bearer <Firebase ID Token> (RS256)
   │  o X-NML-Session-Id (sesión aislada por navegador)
   ▼
[Express Backend: server.ts (/api/vehicles/*)]
   ├─ Seguridad: requireSafeOrigin + resolveCallerIdentity + checkVehicleLookupRateLimit
   ├─ Cifrado y privacidad: server/vehicleSecurity.ts (AES-256-GCM + HMAC-SHA256 + logs sin PII)
   ├─ Motor paralelo: server/vehicleLookupEngine.ts (9 adaptadores + caché TTL 10m + retry controlado)
   └─ Worker de monitoreo: startVehicleMonitoringWorker() cada 15 min (deduplicación por dedupeKey)
   │
   ├─ Persistencia servidor: .nomelavo-data/vehicle-lookup-store.json (cero cédulas en texto plano)
   └─ Persistencia nube (cuando el usuario autentica con Google): Cloud Firestore (reglas Eight Pillars)
```

---

## 2. Esquemas de Base de Datos

### 2.1 Cloud Firestore (`firebase-blueprint.json` + `firestore.rules`)

Todas las colecciones están protegidas bajo `users/{userId}/...` con verificación estricta `request.auth.uid == userId` y `request.auth.token.email_verified == true`:

| Colección | Campos principales | Reglas clave |
| --- | --- | --- |
| `users/{userId}` | `ownerId`, `displayName`, `city`, `habeasDataAccepted`, `reminderLeadDays` (`[30,15,7,3,1]`), `pushEnabled`, `createdAt`, `updatedAt` | `allow list: if false`, `ownerId` y `createdAt` inmutables |
| `users/{userId}/vehicles/{vehicleId}` | `ownerId`, `plate`, `vehicleClass`, `cityCode`, `maskedOwnerDoc`, `isPrimary`, `brand`, `model`, `soatExpiryDate`, `rtmExpiryDate`, `lastLookupAt`, `createdAt`, `updatedAt` | `plate` validada por regex colombiana e inmutable; nunca almacena documento completo |
| `users/{userId}/notifications/{notificationId}` | `ownerId`, `vehicleId`, `category`, `dedupeKey`, `title`, `body`, `severity` (`green/yellow/red/gray`), `read`, `createdAt` | Validación de existencia del vehículo padre; solo `read` mutable por propietario |
| `users/{userId}/lookupAudits/{auditId}` | `ownerId`, `maskedPlate`, `maskedOwnerDoc`, `sourcesCount`, `consentVersion`, `createdAt` | Solo anexado (`allow update: if false`), eliminable en supresión Ley 1581 |

### 2.2 Almacén de Servidor (`.nomelavo-data/vehicle-lookup-store.json`)

- `vehicles[]`: `{ id, ownerId, ownerDocHash (HMAC-SHA256 truncado, cero PII), dossier: IntegralVehicleDossier }`
- `notifications[]`: alertas deduplicadas generadas por el motor de monitoreo
- `emittedDedupeKeys[]`: registro de llaves idempotentes (`{vehicleId}:{category}:{dueDate}:{leadDays}d`)
- `auditLogs[]`: eventos sanitizados con `actorHash`, `maskedPlate`, `maskedOwnerDoc` y expiración de retención a 90 días

---

## 3. Documentación de APIs REST (`/api/vehicles/*`)

Todos los endpoints privados exigen `Authorization: Bearer <Firebase ID Token>` (verificado criptográficamente con certificados públicos x509 de Google) o cabecera `X-NML-Session-Id` de alta entropía.

| Método | Ruta | Descripción | Autorización / Protección |
| --- | --- | --- | --- |
| `GET` | `/api/vehicles/providers/status` | Reporte transparente de proveedores operativos vs pendientes | Público (sin PII) |
| `POST` | `/api/vehicles/lookup` | Consulta integral por placa + tipo/número de documento + consentimientos Ley 1581 | `requireSafeOrigin`, `requireVehicleCaller`, rate limit anti-enumeración (15 req / 10 min) |
| `GET` | `/api/vehicles` | Lista expedientes del propietario autenticado | `requireVehicleCaller` |
| `GET` | `/api/vehicles/:id` | Obtiene el expediente completo de un vehículo autorizado | `requireVehicleCaller` + validación estricta de propiedad (`403`/`404`) |
| `GET` | `/api/vehicles/:id/soat` | Estado SOAT (5 clasificaciones), póliza, tarifa y recordatorios 30/15/7/3/1d | Propietario autorizado |
| `GET` | `/api/vehicles/:id/tecnomecanica` | Vigencia RTM, certificado, CDA y directorio oficial | Propietario autorizado |
| `GET` | `/api/vehicles/:id/fines` | Multas SIMIT separadas en `vehicleFines` vs `ownerPersonFines` | Propietario autorizado |
| `GET` | `/api/vehicles/:id/taxes` | Impuestos vehiculares por jurisdicción departamental | Propietario autorizado |
| `GET` | `/api/vehicles/:id/history` | Historial vehicular (gratuito vs pago) + aviso legal obligatorio | Propietario autorizado |
| `GET` | `/api/vehicles/:id/restrictions` | Pico y Placa operativo hoy, mañana, regional, excepciones y festivos | Propietario autorizado |
| `POST` | `/api/vehicles/:id/refresh?source=...` | Actualización manual global o por fuente individual | Propietario autorizado + rate limit |
| `PATCH` | `/api/vehicles/:id/verified-data` | Sincroniza datos oficiales verificados por el titular, dispara detección de cambios y alertas | Propietario autorizado + rate limit |
| `DELETE` | `/api/vehicles/:id` | Elimina un expediente vehicular autorizado | Propietario autorizado |
| `GET` | `/api/vehicles/monitoring/notifications` | Lista alertas automáticas y auditoría sanitizada del propietario | Propietario autorizado |
| `POST` | `/api/vehicles/monitoring/run` | Ejecuta un ciclo inmediato de evaluación y alertas sin duplicados | Propietario autorizado |
| `PATCH` | `/api/vehicles/monitoring/notifications/:notifId/read` | Marca una alerta como leída | Propietario autorizado |
| `DELETE` | `/api/vehicles/privacy/purge` | Derecho de supresión total (Ley 1581 de 2012) | Propietario autorizado |

---

## 4. Proveedores Conectados vs Pendientes de Convenio

No Me Lavo **no simula ni inventa** registros vehiculares, pólizas, multas ni historiales, ni evade captchas de portales gubernamentales.

| Adaptador | Estado actual | Requisito comercial / institucional | Variables `.env` (solo servidor) |
| --- | --- | --- | --- |
| **Motor Pico y Placa Colombia** | **Operativo en tiempo real** (Bogotá, Medellín, Cali, Barranquilla, Bucaramanga, Cartagena) | Ninguno (normativa municipal pública oficial) | Opcional: `PICO_Y_PLACA_OFFICIAL_FEED_URL`, `PICO_Y_PLACA_OFFICIAL_FEED_KEY` |
| **Clasificador Tarifario SOAT + Directorio Aseguradoras / CDA / Hacienda** | **Operativo** (reglas Superfinanciera y enlaces oficiales por jurisdicción) | Ninguno para consulta informativa; convenio para emisión directa | Ver abajo |
| **RUNT 2.0 (Ficha técnica, SOAT, RTM)** | **Pendiente de convenio/credenciales** | Convenio comercial/tecnológico con Concesión RUNT 2.0 S.A.S. | `RUNT_VEHICLE_API_URL`, `RUNT_VEHICLE_API_KEY`, `RUNT_SOAT_API_*`, `RUNT_RTM_API_*` |
| **SIMIT (FCM)** | **Pendiente de convenio/credenciales** | Convenio autorizado con Federación Colombiana de Municipios | `SIMIT_API_URL`, `SIMIT_API_KEY` |
| **Secretarías de Movilidad** | **Pendiente de convenio municipal** | Convenio con cada Secretaría de Movilidad y CIA habilitados | `MOVILIDAD_<CIUDAD>_API_URL`, `MOVILIDAD_<CIUDAD>_API_KEY` |
| **Secretarías de Hacienda Departamentales** | **Pendiente de convenio departamental** | Convenio con SDH Bogotá y cada Gobernación departamental | `HACIENDA_BOGOTA_API_URL`, `HACIENDA_BOGOTA_API_KEY` |
| **Aseguradoras Autorizadas** | **Pendiente de credenciales de emisión** | Contrato de intermediación vigilado por Superfinanciera (SURA, Bolívar, Mundial, AXA, Estado, Allianz) | `<ASEGURADORA>_SOAT_API_URL`, `<ASEGURADORA>_SOAT_API_KEY` |
| **Fasecolda** | **Pendiente de licencia comercial** | Suscripción/licencia comercial con Fasecolda | `FASECOLDA_API_URL`, `FASECOLDA_API_KEY` |
| **Historial Vehicular Certificado (Pago)** | **Pendiente de contrato** | Contrato de consumo pago con RUNT Histórico / integrador autorizado | `VEHICLE_HISTORY_API_URL`, `VEHICLE_HISTORY_API_KEY` |
| **Avalúos Comerciales / SIBGA** | **Pendiente de licencia** | Licencia de proveedor autorizado de avalúos automotrices | `APPRAISAL_API_URL`, `APPRAISAL_API_KEY` |
| **Firebase Cloud Messaging (Push servidor)** | **Listo en arquitectura / pendiente credenciales** | Cuenta de servicio FCM para envíos push en segundo plano | `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, `FCM_PRIVATE_KEY` |

---

## 5. Seguridad y Privacidad (Ley 1581 de 2012)

1. **Consentimiento informado obligatorio**: el formulario exige aceptación explícita del tratamiento de datos (versión `CO-LEY-1581-2012-v1`) y confirmación de titularidad/autorización.
2. **Minimización y enmascaramiento**: nunca se persiste ni registra el documento completo del propietario en disco, Firestore ni logs; únicamente se conserva versión enmascarada (`CC ••••050`) y digest HMAC-SHA256 con sal. Motor, chasis y VIN se enmascaran automáticamente.
3. **Cifrado autenticado**: `server/vehicleSecurity.ts` implementa AES-256-GCM con llave administrada mediante `VEHICLE_DATA_ENCRYPTION_KEY`.
4. **Control de acceso estricto**: verificación criptográfica RS256 de tokens de Firebase Auth + aislamiento total por propietario (`403 Forbidden` en intentos cruzados).
5. **Anti-enumeración**: limitador dedicado de 15 consultas por ventana de 10 minutos con respuesta `429 Too Many Requests` y encabezado `Retry-After`.
6. **Derecho de supresión y retención**: eliminación inmediata de expedientes, alertas y registros en Firestore (`DELETE /api/vehicles/privacy/purge`), y retención acotada de 90 días en bitácoras sanitizadas.

---

## 6. Suite de Pruebas Implementada

- **Pruebas unitarias de lógica vehicular (`src/utils/vehicleLookupLogic.test.ts`)**: validación de placas (carros, motos, eléctricos, híbridos, comerciales), validación de documentos (`CC`, `CE`, `NIT`, `TI`, `PPT`, `PAS`), enmascaramiento PII/VIN, 5 estados SOAT, cálculo de recordatorios 30/15/7/3/1 días y jurisdicciones tributarias.
- **Pruebas de integración y seguridad (`server/vehicleLookupEngine.test.ts`)**: ejecución paralela de los 9 adaptadores, caché TTL, cero almacenamiento de cédula sin enmascarar, aislamiento entre propietarios (`ownerA` vs `ownerB`), separación estricta de multas del vehículo vs propietario, detección de cambios, deduplicación del motor de monitoreo, rate limiting anti-enumeración, cifrado AES-256-GCM y supresión Ley 1581.
- **Validación estática de reglas Firestore**: `npx eslint firestore.rules` con `@firebase/eslint-plugin-security-rules` (0 errores).
