import {
  sanitizeDownloadFilename,
  validateDocumentSignature,
  type StoredDocumentMeta,
} from './insuranceLogic';
import { generateLocalId } from './vehicleLogic';

const DB_NAME = 'nomelavo_insurance_vault_v1';
const STORE_NAME = 'documents';
const DB_VERSION = 1;

interface VaultRecord {
  id: string;
  blob: Blob;
  meta: StoredDocumentMeta;
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Tu navegador no soporta bóveda documental offline (IndexedDB).'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('No se pudo abrir la bóveda de documentos.'));
  });
}

async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuf = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return `local_${buffer.byteLength}_${Date.now().toString(16)}`;
}

export async function storeDocumentInVault(input: {
  file: File;
  plate: string;
  kind: StoredDocumentMeta['kind'];
  label: string;
}): Promise<{ ok: true; meta: StoredDocumentMeta } | { ok: false; error: string }> {
  const { file, plate, kind, label } = input;
  const buffer = await file.arrayBuffer();
  const headerBytes = new Uint8Array(buffer.slice(0, 16));
  const check = validateDocumentSignature(headerBytes, file.type, file.size);
  if (!check.valid) {
    return { ok: false, error: check.error ?? 'Archivo no válido.' };
  }

  const sha256Hex = await computeSha256Hex(buffer);
  const id = generateLocalId('doc');
  const safeName = sanitizeDownloadFilename(file.name);
  const meta: StoredDocumentMeta = {
    id,
    plate: plate.toUpperCase().replace(/[^A-Z0-9]/g, ''),
    kind,
    fileName: safeName,
    mimeType: file.type as StoredDocumentMeta['mimeType'],
    sizeBytes: file.size,
    sha256Hex,
    uploadedAt: new Date().toISOString(),
    label: label.trim() || safeName,
  };

  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const record: VaultRecord = {
        id,
        blob: new Blob([buffer], { type: meta.mimeType }),
        meta,
      };
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Error guardando documento en bóveda.'));
    });
    db.close();
    return { ok: true, meta };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'No se pudo almacenar el documento en el dispositivo.',
    };
  }
}

export async function downloadDocumentFromVault(
  docId: string,
  fallbackFileName: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const db = await openVaultDb();
    const record = await new Promise<VaultRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(docId);
      req.onsuccess = () => resolve(req.result as VaultRecord | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();

    if (!record || !(record.blob instanceof Blob)) {
      return { ok: false, error: 'El archivo no está disponible en este dispositivo.' };
    }

    const url = URL.createObjectURL(record.blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = sanitizeDownloadFilename(record.meta?.fileName || fallbackFileName);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    return { ok: true };
  } catch {
    return { ok: false, error: 'No se pudo descargar el archivo desde la bóveda local.' };
  }
}

export async function downloadPrivateFileFromUrl(
  url: string,
  fallbackFileName: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const safeName = sanitizeDownloadFilename(fallbackFileName);
    const link = document.createElement('a');
    link.href = url;
    link.download = safeName;
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return { ok: true };
  } catch {
    return { ok: false, error: 'No se pudo descargar el documento desde la nube privada.' };
  }
}

export async function deleteDocumentFromVault(docId: string): Promise<void> {
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(docId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore deletion failure if already removed
  }
}

/**
 * Purges ALL private cached documents from the local IndexedDB vault on sign-out
 * without touching cloud Storage or Firestore records.
 */
export async function clearDocumentVault(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Fallback: attempt deleting the database directly
    try {
      indexedDB.deleteDatabase(DB_NAME);
    } catch {
      // ignore
    }
  }
}
