import { STORAGE_KEY } from './constants.ts';
import type {
  CloudConflictInfo,
  CloudSyncState,
  CloudSyncStatus,
  GamerProfile,
  PersistedCafeData,
  ProfileProvider,
} from './types.ts';

const PROFILES_REGISTRY_KEY = 'brew_heights_profiles_registry_v1';
const PROFILE_SAVE_PREFIX = 'brew_heights_profile_save_v1:';
const CLOUD_MIRROR_PREFIX = 'brew_heights_cloud_mirror_v1:';
const GOOGLE_SESSION_PREFIX = 'brew_heights_google_session_v1:';
const GIS_SCRIPT_SELECTOR = 'script[data-brew-heights-gis="true"]';

export const AVATAR_PRESETS = [
  { id: 'barista', label: 'Barista', emoji: '☕', color: '#f59e0b' },
  { id: 'chef', label: 'Chef', emoji: '👩‍🍳', color: '#ef4444' },
  { id: 'baker', label: 'Baker', emoji: '🥐', color: '#d97706' },
  { id: 'roaster', label: 'Roaster', emoji: '🔥', color: '#0f766e' },
] as const;

export type AvatarPreset = (typeof AVATAR_PRESETS)[number];

export function getAvatarPreset(avatarId: string): AvatarPreset {
  return AVATAR_PRESETS.find((preset) => preset.id === avatarId) ?? AVATAR_PRESETS[0];
}

export function avatarEmoji(avatarId: string): string {
  return getAvatarPreset(avatarId).emoji;
}

export interface GoogleSignInResult {
  ok: boolean;
  code: 'ok' | 'not_configured' | 'cancelled' | 'error';
  message: string;
}

export interface GoogleIdentity {
  sub: string;
  email?: string;
  name?: string;
}

interface GoogleTokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface GoogleTokenClient {
  requestAccessToken: (overrides?: { prompt?: string }) => void;
}

interface GoogleOAuth2 {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    callback: (response: GoogleTokenResponse) => void;
    error_callback?: (error: { type?: string; message?: string }) => void;
  }) => GoogleTokenClient;
}

interface GoogleIdentityServices {
  accounts?: {
    oauth2?: GoogleOAuth2;
    id?: {
      initialize: (config: {
        client_id: string;
        callback: (response: { credential?: string }) => void;
      }) => void;
      prompt?: () => void;
    };
  };
}

interface SaveEnvelope {
  version: 1;
  profileId: string;
  updatedAt: number;
  data: PersistedCafeData;
}

interface ProfileRegistry {
  version: 1;
  activeProfileId: string;
  profiles: GamerProfile[];
}

export interface CloudSaveRecord {
  profileId: string;
  updatedAt: number;
  data: PersistedCafeData;
  profile?: {
    displayName?: string;
    email?: string;
  };
}

export interface CloudSaveAdapter {
  readonly kind: 'local-mirror' | 'rest';
  readonly label: string;
  pull(profileId: string, token: string | null): Promise<CloudSaveRecord | null>;
  push(record: CloudSaveRecord, token: string | null): Promise<void>;
  remove?: (profileId: string, token: string | null) => Promise<void>;
}

class GoogleAuthError extends Error {
  public readonly code: 'cancelled' | 'error';

  constructor(code: 'cancelled' | 'error', message: string) {
    super(message);
    this.name = 'GoogleAuthError';
    this.code = code;
  }
}

class CloudHttpError extends Error {
  public readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'CloudHttpError';
    this.status = status;
  }
}

// ---------------------------------------------------------------------------
// Optional runtime configuration (public values only; never hardcode secrets)
// ---------------------------------------------------------------------------

function readGoogleClientId(): string | undefined {
  const value = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined;
}

function readCloudApiUrl(): string | undefined {
  const direct = import.meta.env.VITE_CLOUD_API_URL as string | undefined;
  const fallback = import.meta.env.VITE_CLOUD_SAVE_URL as string | undefined;
  const value = (direct ?? fallback) as string | undefined;
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim().replace(/\/+$/, '');
  return trimmed.length > 0 ? trimmed : undefined;
}

// ---------------------------------------------------------------------------
// Storage helpers with in-memory fallback for sandboxed/private contexts
// ---------------------------------------------------------------------------

const memoryStore = new Map<string, string>();
const memorySessionStore = new Map<string, string>();

function localGet(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key);
    }
  } catch {
    // Fall through to memory store.
  }
  return memoryStore.get(key) ?? null;
}

function localSet(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
      return;
    }
  } catch {
    // Fall through to memory store.
  }
  memoryStore.set(key, value);
}

function localRemove(key: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors.
  }
  memoryStore.delete(key);
}

function sessionGet(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage.getItem(key);
    }
  } catch {
    // Fall through to memory session store.
  }
  return memorySessionStore.get(key) ?? null;
}

function sessionSet(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(key, value);
      return;
    }
  } catch {
    // Fall through to memory session store.
  }
  memorySessionStore.set(key, value);
}

function sessionRemove(key: string): void {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors.
  }
  memorySessionStore.delete(key);
}

function safeParseJson(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isPersistedCafeDataLike(value: unknown): value is PersistedCafeData {
  return isRecord(value) && value.version === 1 && typeof value.cash === 'number';
}

function profileSaveKey(profileId: string): string {
  return `${PROFILE_SAVE_PREFIX}${encodeURIComponent(profileId)}`;
}

function cloudMirrorKey(profileId: string): string {
  return `${CLOUD_MIRROR_PREFIX}${encodeURIComponent(profileId)}`;
}

function googleSessionKey(profileId: string): string {
  return `${GOOGLE_SESSION_PREFIX}${encodeURIComponent(profileId)}`;
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value) ?? 'null';
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`).join(',')}}`;
}

function normalizeProfile(raw: unknown, fallbackId: string): GamerProfile | null {
  if (!isRecord(raw)) return null;
  const id = typeof raw.id === 'string' && raw.id.trim().length > 0 ? raw.id : fallbackId;
  const provider: ProfileProvider = raw.provider === 'google' ? 'google' : 'guest';
  const displayName =
    typeof raw.displayName === 'string' && raw.displayName.trim().length > 0
      ? raw.displayName.trim().slice(0, 24)
      : provider === 'google'
        ? 'Google Player'
        : 'Guest Player';
  const avatarId =
    typeof raw.avatarId === 'string' && AVATAR_PRESETS.some((preset) => preset.id === raw.avatarId)
      ? raw.avatarId
      : AVATAR_PRESETS[0].id;
  const createdAt = typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now();
  const lastSyncAt =
    typeof raw.lastSyncAt === 'number' && Number.isFinite(raw.lastSyncAt) ? raw.lastSyncAt : null;
  const email = typeof raw.email === 'string' && raw.email.trim().length > 0 ? raw.email.trim() : undefined;
  return {
    id,
    displayName,
    avatarId,
    provider,
    ...(email ? { email } : {}),
    createdAt,
    lastSyncAt,
  };
}

function parseEnvelope(raw: string | null, expectedProfileId: string): SaveEnvelope | null {
  const value = safeParseJson(raw);
  if (!isRecord(value)) return null;
  // Envelope shape: { version: 1, profileId, updatedAt, data }
  if (value.version === 1 && isRecord(value.data) && isPersistedCafeDataLike(value.data)) {
    const updatedAt =
      typeof value.updatedAt === 'number' && Number.isFinite(value.updatedAt) ? value.updatedAt : Date.now();
    return {
      version: 1,
      profileId: typeof value.profileId === 'string' ? value.profileId : expectedProfileId,
      updatedAt,
      data: value.data,
    };
  }
  // Defensive: raw legacy save payload without envelope.
  if (isPersistedCafeDataLike(value)) {
    return {
      version: 1,
      profileId: expectedProfileId,
      updatedAt: Date.now(),
      data: value,
    };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Cloud save adapters
// ---------------------------------------------------------------------------

class LocalMirrorCloudAdapter implements CloudSaveAdapter {
  public readonly kind = 'local-mirror' as const;
  public readonly label = 'Local cloud mirror (no backend configured)';

  public async pull(profileId: string): Promise<CloudSaveRecord | null> {
    const raw = localGet(cloudMirrorKey(profileId));
    const envelope = parseEnvelope(raw, profileId);
    if (!envelope) return null;
    return {
      profileId,
      updatedAt: envelope.updatedAt,
      data: envelope.data,
    };
  }

  public async push(record: CloudSaveRecord): Promise<void> {
    const envelope: SaveEnvelope = {
      version: 1,
      profileId: record.profileId,
      updatedAt: record.updatedAt,
      data: record.data,
    };
    localSet(cloudMirrorKey(record.profileId), JSON.stringify(envelope));
  }

  public async remove(profileId: string): Promise<void> {
    localRemove(cloudMirrorKey(profileId));
  }
}

class RestCloudSaveAdapter implements CloudSaveAdapter {
  public readonly kind = 'rest' as const;
  public readonly label: string;
  private readonly baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
    this.label = `REST endpoint (${baseUrl})`;
  }

  private endpoint(profileId: string): string {
    return `${this.baseUrl}/profiles/${encodeURIComponent(profileId)}/save`;
  }

  private headers(token: string | null): Record<string, string> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    return headers;
  }

  public async pull(profileId: string, token: string | null): Promise<CloudSaveRecord | null> {
    const response = await fetch(this.endpoint(profileId), {
      method: 'GET',
      headers: this.headers(token),
      cache: 'no-store',
    });
    if (response.status === 404) return null;
    if (!response.ok) {
      throw new CloudHttpError(response.status, `Cloud save request failed (${response.status}).`);
    }
    const body = (await response.json()) as unknown;
    const candidate = isRecord(body) && isRecord(body.record) ? body.record : body;
    if (!isRecord(candidate) || !isPersistedCafeDataLike(candidate.data)) return null;
    const updatedAt =
      typeof candidate.updatedAt === 'number' && Number.isFinite(candidate.updatedAt)
        ? candidate.updatedAt
        : Date.now();
    return {
      profileId,
      updatedAt,
      data: candidate.data,
      ...(isRecord(candidate.profile) ? { profile: candidate.profile as CloudSaveRecord['profile'] } : {}),
    };
  }

  public async push(record: CloudSaveRecord, token: string | null): Promise<void> {
    const response = await fetch(this.endpoint(record.profileId), {
      method: 'PUT',
      headers: this.headers(token),
      body: JSON.stringify(record),
    });
    if (!response.ok) {
      throw new CloudHttpError(response.status, `Cloud save upload failed (${response.status}).`);
    }
  }

  public async remove(profileId: string, token: string | null): Promise<void> {
    const response = await fetch(this.endpoint(profileId), {
      method: 'DELETE',
      headers: this.headers(token),
    });
    if (!response.ok && response.status !== 404) {
      throw new CloudHttpError(response.status, `Cloud save reset failed (${response.status}).`);
    }
  }
}

// ---------------------------------------------------------------------------
// Google Identity Services loader + helpers
// ---------------------------------------------------------------------------

let gisLoadPromise: Promise<void> | null = null;

function getGoogleGlobal(): GoogleIdentityServices | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { google?: GoogleIdentityServices };
  return w.google ?? null;
}

function loadGoogleIdentityScript(): Promise<void> {
  if (getGoogleGlobal()?.accounts?.oauth2) return Promise.resolve();
  if (gisLoadPromise) return gisLoadPromise;
  gisLoadPromise = new Promise<void>((resolve, reject) => {
    if (typeof document === 'undefined') {
      gisLoadPromise = null;
      reject(new Error('Google Identity Services requires a browser environment.'));
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>(GIS_SCRIPT_SELECTOR);
    if (existing) {
      if (getGoogleGlobal()?.accounts?.oauth2) {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          gisLoadPromise = null;
          reject(new Error('Failed to load Google Identity Services.'));
        },
        { once: true },
      );
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.dataset.brewHeightsGis = 'true';
    script.addEventListener('load', () => resolve(), { once: true });
    script.addEventListener(
      'error',
      () => {
        gisLoadPromise = null;
        script.remove();
        reject(new Error('Failed to load Google Identity Services.'));
      },
      { once: true },
    );
    document.head.appendChild(script);
  });
  return gisLoadPromise;
}

function decodeBase64Url(segment: string): string {
  const normalized = segment.replaceAll('-', '+').replaceAll('_', '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

/** Parses a Google Identity Services ID-token credential without external libraries. */
export function parseGoogleCredential(credential: string): GoogleIdentity | null {
  try {
    const parts = credential.split('.');
    if (parts.length < 2) return null;
    const payload = JSON.parse(decodeBase64Url(parts[1])) as unknown;
    if (!isRecord(payload)) return null;
    if (typeof payload.sub !== 'string' || payload.sub.length === 0) return null;
    return {
      sub: payload.sub,
      ...(typeof payload.email === 'string' ? { email: payload.email } : {}),
      ...(typeof payload.name === 'string' ? { name: payload.name } : {}),
    };
  } catch {
    return null;
  }
}

async function fetchGoogleUserInfo(accessToken: string): Promise<GoogleIdentity> {
  const response = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) {
    throw new GoogleAuthError('error', `Google profile lookup failed (${response.status}).`);
  }
  const body = (await response.json()) as unknown;
  if (!isRecord(body) || typeof body.sub !== 'string' || body.sub.length === 0) {
    throw new GoogleAuthError('error', 'Google did not return a valid player profile.');
  }
  return {
    sub: body.sub,
    ...(typeof body.email === 'string' ? { email: body.email } : {}),
    ...(typeof body.name === 'string' ? { name: body.name } : {}),
  };
}

// ---------------------------------------------------------------------------
// ProfileCloudManager
// ---------------------------------------------------------------------------

export class ProfileCloudManager {
  private profiles: GamerProfile[] = [];
  private activeProfileId = '';
  private readonly googleClientId: string | undefined;
  private readonly cloudAdapter: CloudSaveAdapter;
  private readonly listeners = new Set<() => void>();
  private readonly sessionTokens = new Map<string, string>();
  private reloadHandler: (data: PersistedCafeData | null) => void = () => {};
  private syncState: CloudSyncState = {
    status: 'local',
    message: 'Guest profile — saves locally on this device.',
    lastSyncAt: null,
  };
  private pendingConflict: {
    profileId: string;
    localUpdatedAt: number;
    cloudUpdatedAt: number;
    localData: PersistedCafeData;
    cloudData: PersistedCafeData;
  } | null = null;
  private syncDebounceTimer: number | null = null;
  private syncInFlight: Promise<void> | null = null;
  private syncQueued = false;
  private lastAuthError: string | null = null;

  private readonly handleOnline = (): void => {
    const profile = this.getActiveProfile();
    if (profile.provider === 'google' && !this.pendingConflict) {
      void this.syncNow(false);
    }
  };

  private readonly handleOffline = (): void => {
    const profile = this.getActiveProfile();
    if (profile.provider === 'google' && !this.pendingConflict) {
      this.setStatus('offline', 'Offline — changes are saved locally and will sync when you reconnect.');
    }
  };

  constructor() {
    this.googleClientId = readGoogleClientId();
    const cloudUrl = readCloudApiUrl();
    this.cloudAdapter = cloudUrl ? new RestCloudSaveAdapter(cloudUrl) : new LocalMirrorCloudAdapter();
    this.initRegistry();
    this.restoreSessionTokens();
    this.refreshInitialSyncState();

    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.handleOnline);
      window.addEventListener('offline', this.handleOffline);
      const profile = this.getActiveProfile();
      if (profile.provider === 'google') {
        window.setTimeout(() => {
          const current = this.getActiveProfile();
          if (current.provider === 'google' && !this.pendingConflict) {
            void this.syncNow(false);
          }
        }, 0);
      }
    }
  }

  public dispose(): void {
    if (this.syncDebounceTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.syncDebounceTimer);
      this.syncDebounceTimer = null;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.handleOnline);
      window.removeEventListener('offline', this.handleOffline);
    }
    this.listeners.clear();
  }

  // ---- Registry & migration -------------------------------------------------

  private initRegistry(): void {
    const raw = safeParseJson(localGet(PROFILES_REGISTRY_KEY));
    let loadedProfiles: GamerProfile[] = [];
    let loadedActiveId = '';
    if (isRecord(raw) && raw.version === 1 && Array.isArray(raw.profiles)) {
      loadedProfiles = raw.profiles
        .map((entry, index) => normalizeProfile(entry, `profile-${index}`))
        .filter((entry): entry is GamerProfile => entry !== null);
      if (typeof raw.activeProfileId === 'string') {
        loadedActiveId = raw.activeProfileId;
      }
    }

    if (loadedProfiles.length > 0) {
      this.profiles = loadedProfiles;
      this.activeProfileId = this.profiles.some((p) => p.id === loadedActiveId)
        ? loadedActiveId
        : this.profiles[0].id;
    } else {
      const guest: GamerProfile = {
        id: 'guest-default',
        displayName: 'Guest Player',
        avatarId: AVATAR_PRESETS[0].id,
        provider: 'guest',
        createdAt: Date.now(),
        lastSyncAt: null,
      };
      this.profiles = [guest];
      this.activeProfileId = guest.id;
    }

    this.migrateLegacySaveIfNeeded();
    if (loadedProfiles.length === 0) {
      this.persistRegistry();
    }
  }

  private migrateLegacySaveIfNeeded(): void {
    const legacyRaw = localGet(STORAGE_KEY);
    if (!legacyRaw) return;
    const legacy = safeParseJson(legacyRaw);
    if (!isPersistedCafeDataLike(legacy)) return;
    const active = this.getActiveProfile();
    // Only migrate into a guest profile that has no save yet.
    if (active.provider !== 'guest') return;
    if (this.readEnvelope(active.id)) return;
    const envelope: SaveEnvelope = {
      version: 1,
      profileId: active.id,
      updatedAt: Date.now(),
      data: legacy,
    };
    this.writeEnvelope(active.id, envelope);
    localRemove(STORAGE_KEY);
    this.hasMigratedLegacySave = true;
  }

  private hasMigratedLegacySave = false;

  private restoreSessionTokens(): void {
    for (const profile of this.profiles) {
      if (profile.provider !== 'google') continue;
      const token = sessionGet(googleSessionKey(profile.id));
      if (token) this.sessionTokens.set(profile.id, token);
    }
  }

  private refreshInitialSyncState(): void {
    const profile = this.getActiveProfile();
    if (profile.provider === 'google') {
      this.syncState = {
        status: 'local',
        message: 'Google profile loaded — syncing save…',
        lastSyncAt: profile.lastSyncAt,
      };
    } else {
      this.syncState = {
        status: 'local',
        message: this.hasMigratedLegacySave
          ? 'Legacy save migrated to your guest profile.'
          : 'Guest profile — saves locally on this device.',
        lastSyncAt: null,
      };
    }
  }

  private persistRegistry(): void {
    const registry: ProfileRegistry = {
      version: 1,
      activeProfileId: this.activeProfileId,
      profiles: this.profiles,
    };
    localSet(PROFILES_REGISTRY_KEY, JSON.stringify(registry));
  }

  // ---- Public read state ----------------------------------------------------

  public getProfiles(): GamerProfile[] {
    return this.profiles.map((profile) => ({ ...profile }));
  }

  public getActiveProfile(): GamerProfile {
    const found = this.profiles.find((profile) => profile.id === this.activeProfileId);
    if (found) return { ...found };
    // Defensive fallback if registry got corrupted at runtime.
    const fallback: GamerProfile = {
      id: 'guest-default',
      displayName: 'Guest Player',
      avatarId: AVATAR_PRESETS[0].id,
      provider: 'guest',
      createdAt: Date.now(),
      lastSyncAt: null,
    };
    this.profiles = [fallback];
    this.activeProfileId = fallback.id;
    return { ...fallback };
  }

  private getActiveProfileRef(): GamerProfile {
    let found = this.profiles.find((profile) => profile.id === this.activeProfileId);
    if (!found) {
      found = {
        id: 'guest-default',
        displayName: 'Guest Player',
        avatarId: AVATAR_PRESETS[0].id,
        provider: 'guest',
        createdAt: Date.now(),
        lastSyncAt: null,
      };
      this.profiles = [found];
      this.activeProfileId = found.id;
    }
    return found;
  }

  public getSyncState(): CloudSyncState {
    return { ...this.syncState };
  }

  public getPendingConflict(): CloudConflictInfo | null {
    if (!this.pendingConflict) return null;
    return {
      profileId: this.pendingConflict.profileId,
      localUpdatedAt: this.pendingConflict.localUpdatedAt,
      cloudUpdatedAt: this.pendingConflict.cloudUpdatedAt,
    };
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  public isGoogleConfigured(): boolean {
    return Boolean(this.googleClientId);
  }

  public canUseDevTestAccount(): boolean {
    return import.meta.env.DEV === true;
  }

  public getLastAuthError(): string | null {
    return this.lastAuthError;
  }

  public getCloudBackendLabel(): string {
    return this.cloudAdapter.label;
  }

  public isUsingRemoteCloud(): boolean {
    return this.cloudAdapter.kind === 'rest';
  }

  public preloadGoogleSignIn(): void {
    if (!this.googleClientId) return;
    void loadGoogleIdentityScript().catch(() => {
      // Errors are surfaced when the player explicitly attempts sign-in.
    });
  }

  // ---- Local save storage ---------------------------------------------------

  public setReloadHandler(handler: (data: PersistedCafeData | null) => void): void {
    this.reloadHandler = handler;
  }

  private readEnvelope(profileId: string): SaveEnvelope | null {
    return parseEnvelope(localGet(profileSaveKey(profileId)), profileId);
  }

  private writeEnvelope(profileId: string, envelope: SaveEnvelope): void {
    localSet(profileSaveKey(profileId), JSON.stringify(envelope));
  }

  public readActiveSave(): PersistedCafeData | null {
    const profile = this.getActiveProfile();
    return this.readEnvelope(profile.id)?.data ?? null;
  }

  public writeActiveSave(data: PersistedCafeData): void {
    const profile = this.getActiveProfileRef();
    const existing = this.readEnvelope(profile.id);
    const now = Date.now();
    const updatedAt = existing ? Math.max(now, existing.updatedAt + 1) : now;
    const envelope: SaveEnvelope = {
      version: 1,
      profileId: profile.id,
      updatedAt,
      data,
    };
    this.writeEnvelope(profile.id, envelope);

    if (profile.provider === 'google') {
      this.scheduleDebouncedSync();
    } else if (this.syncState.status !== 'local' || this.syncState.lastSyncAt !== null) {
      this.setStatus('local', 'Guest profile — saves locally on this device.');
    }
  }

  public exportActiveSave(): string | null {
    const profile = this.getActiveProfile();
    const envelope = this.readEnvelope(profile.id);
    if (!envelope) return null;
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        profile: {
          id: profile.id,
          displayName: profile.displayName,
          provider: profile.provider,
        },
        save: envelope.data,
      },
      null,
      2,
    );
  }

  public async resetActiveSave(): Promise<void> {
    const profile = this.getActiveProfileRef();
    localRemove(profileSaveKey(profile.id));
    this.pendingConflict = null;
    this.clearDebounceTimer();
    profile.lastSyncAt = null;
    this.persistRegistry();
    if (profile.provider === 'google') {
      const token = this.getToken(profile.id);
      if (this.cloudAdapter.kind === 'local-mirror' || token) {
        try {
          await this.cloudAdapter.remove?.(profile.id, token);
        } catch {
          // Local reset still succeeds even if the remote delete fails.
        }
      }
      this.setStatus('local', 'Save cleared on this device and cloud. Start a new café anytime.');
    } else {
      this.setStatus('local', 'Guest save reset. Start a new café anytime.');
    }
    this.reloadHandler(null);
    this.emit();
  }

  // ---- Profiles lifecycle ---------------------------------------------------

  public switchProfile(profileId: string): boolean {
    const target = this.profiles.find((profile) => profile.id === profileId);
    if (!target) return false;
    if (target.id === this.activeProfileId) return true;
    this.activeProfileId = target.id;
    this.pendingConflict = null;
    this.clearDebounceTimer();
    this.lastAuthError = null;
    this.persistRegistry();
    this.reloadHandler(this.readActiveSave());
    if (target.provider === 'google') {
      this.setStatus('local', 'Switched profile — syncing save…');
      void this.syncNow(false);
    } else {
      this.setStatus('local', 'Guest profile — saves locally on this device.');
    }
    this.emit();
    return true;
  }

  public createGuestProfile(name?: string): GamerProfile {
    const guestCount = this.profiles.filter((profile) => profile.provider === 'guest').length;
    const id = `guest-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const displayName =
      name && name.trim().length > 0
        ? name.trim().slice(0, 24)
        : guestCount === 0
          ? 'Guest Player'
          : `Guest ${guestCount + 1}`;
    const profile: GamerProfile = {
      id,
      displayName,
      avatarId: AVATAR_PRESETS[guestCount % AVATAR_PRESETS.length].id,
      provider: 'guest',
      createdAt: Date.now(),
      lastSyncAt: null,
    };
    this.profiles.push(profile);
    this.persistRegistry();
    this.switchProfile(id);
    return { ...profile };
  }

  public updateActiveProfile(patch: { displayName?: string; avatarId?: string }): void {
    const profile = this.getActiveProfileRef();
    let changed = false;
    if (patch.displayName !== undefined) {
      const trimmed = patch.displayName.trim().slice(0, 24);
      if (trimmed.length > 0 && trimmed !== profile.displayName) {
        profile.displayName = trimmed;
        changed = true;
      }
    }
    if (patch.avatarId !== undefined) {
      const valid = AVATAR_PRESETS.some((preset) => preset.id === patch.avatarId);
      if (valid && patch.avatarId !== profile.avatarId) {
        profile.avatarId = patch.avatarId;
        changed = true;
      }
    }
    if (!changed) return;
    this.persistRegistry();
    this.emit();
  }

  // ---- Google Sign-In -------------------------------------------------------

  public async signInWithGoogle(): Promise<GoogleSignInResult> {
    if (!this.googleClientId) {
      this.lastAuthError =
        'Google Sign-In is not configured yet. Set VITE_GOOGLE_CLIENT_ID to enable it. Guest local play is fully available.';
      this.emit();
      return { ok: false, code: 'not_configured', message: this.lastAuthError };
    }
    this.lastAuthError = null;
    try {
      await loadGoogleIdentityScript();
      const google = getGoogleGlobal();
      const oauth2 = google?.accounts?.oauth2;
      if (!oauth2?.initTokenClient) {
        throw new GoogleAuthError('error', 'Google Identity Services did not load correctly.');
      }
      const clientId = this.googleClientId;
      const accessToken = await new Promise<string>((resolve, reject) => {
        let settled = false;
        const settle = (fn: () => void): void => {
          if (settled) return;
          settled = true;
          fn();
        };
        const client = oauth2.initTokenClient({
          client_id: clientId,
          scope: 'openid email profile',
          callback: (response) => {
            if (response.error || !response.access_token) {
              const cancelled = response.error === 'access_denied' || response.error === 'popup_closed';
              settle(() =>
                reject(
                  new GoogleAuthError(
                    cancelled ? 'cancelled' : 'error',
                    response.error_description ?? response.error ?? 'Google sign-in did not return an access token.',
                  ),
                ),
              );
              return;
            }
            const token = response.access_token;
            settle(() => resolve(token));
          },
          error_callback: (error) => {
            const cancelled = error.type === 'popup_closed' || error.type === 'popup_failed_to_open';
            settle(
              () =>
                reject(
                  new GoogleAuthError(
                    cancelled ? 'cancelled' : 'error',
                    error.message ?? 'Google sign-in was cancelled or blocked by the browser.',
                  ),
                ),
            );
          },
        });
        client.requestAccessToken({ prompt: 'select_account' });
      });

      const identity = await fetchGoogleUserInfo(accessToken);
      this.activateGoogleIdentity(identity, accessToken);
      return {
        ok: true,
        code: 'ok',
        message: `Signed in as ${identity.email ?? identity.name ?? 'Google player'}. Syncing save…`,
      };
    } catch (error) {
      const cancelled = error instanceof GoogleAuthError && error.code === 'cancelled';
      const message =
        error instanceof Error ? error.message : 'Google sign-in failed. Please try again.';
      this.lastAuthError = cancelled ? 'Google sign-in was cancelled.' : message;
      this.emit();
      return { ok: false, code: cancelled ? 'cancelled' : 'error', message: this.lastAuthError };
    }
  }

  public async signInWithDevTestAccount(): Promise<GoogleSignInResult> {
    if (!this.canUseDevTestAccount()) {
      const message = 'Dev test sign-in is only available in local development.';
      this.lastAuthError = message;
      this.emit();
      return { ok: false, code: 'not_configured', message };
    }
    this.lastAuthError = null;
    const identity: GoogleIdentity = {
      sub: 'dev-test-gamer',
      email: 'dev.gamer@local.test',
      name: 'Dev Test Gamer',
    };
    this.activateGoogleIdentity(identity, 'dev-test-token');
    return { ok: true, code: 'ok', message: 'Signed in with the explicit DEV test account (no real Google auth).' };
  }

  private activateGoogleIdentity(identity: GoogleIdentity, accessToken: string | null): void {
    const id = `google-${identity.sub.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    const previousActiveId = this.activeProfileId;
    let profile = this.profiles.find((entry) => entry.id === id);
    if (!profile) {
      profile = {
        id,
        displayName:
          identity.name?.trim().slice(0, 24) ||
          identity.email?.split('@')[0]?.slice(0, 24) ||
          'Google Player',
        avatarId: 'chef',
        provider: 'google',
        ...(identity.email ? { email: identity.email } : {}),
        createdAt: Date.now(),
        lastSyncAt: null,
      };
      this.profiles.push(profile);
      // Link the current guest save to this new Google profile if it has none yet.
      const sourceEnvelope = this.readEnvelope(previousActiveId);
      if (sourceEnvelope && !this.readEnvelope(id)) {
        this.writeEnvelope(id, {
          version: 1,
          profileId: id,
          updatedAt: Date.now(),
          data: sourceEnvelope.data,
        });
      }
    } else if (identity.email && profile.email !== identity.email) {
      profile.email = identity.email;
    }

    if (accessToken) {
      this.sessionTokens.set(id, accessToken);
      sessionSet(googleSessionKey(id), accessToken);
    }
    this.activeProfileId = id;
    this.pendingConflict = null;
    this.clearDebounceTimer();
    this.persistRegistry();
    this.reloadHandler(this.readActiveSave());
    this.setStatus('local', 'Signed in — syncing save…');
    this.emit();
    void this.syncNow(false);
  }

  public signOut(): void {
    const profile = this.getActiveProfile();
    if (profile.provider !== 'google') return;
    this.sessionTokens.delete(profile.id);
    sessionRemove(googleSessionKey(profile.id));
    this.clearDebounceTimer();
    this.pendingConflict = null;
    this.lastAuthError = null;
    let guest = this.profiles.find((entry) => entry.provider === 'guest');
    if (!guest) {
      guest = {
        id: 'guest-default',
        displayName: 'Guest Player',
        avatarId: AVATAR_PRESETS[0].id,
        provider: 'guest',
        createdAt: Date.now(),
        lastSyncAt: null,
      };
      this.profiles.push(guest);
    }
    this.activeProfileId = guest.id;
    this.persistRegistry();
    this.reloadHandler(this.readActiveSave());
    this.setStatus('local', 'Signed out — playing as guest on this device.');
    this.emit();
  }

  // ---- Cloud sync -----------------------------------------------------------

  private getToken(profileId: string): string | null {
    return this.sessionTokens.get(profileId) ?? sessionGet(googleSessionKey(profileId));
  }

  private clearDebounceTimer(): void {
    if (this.syncDebounceTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.syncDebounceTimer);
    }
    this.syncDebounceTimer = null;
  }

  private scheduleDebouncedSync(): void {
    if (typeof window === 'undefined') return;
    if (this.pendingConflict) return;
    this.clearDebounceTimer();
    this.syncDebounceTimer = window.setTimeout(() => {
      this.syncDebounceTimer = null;
      void this.syncNow(false);
    }, 1400);
  }

  private setStatus(status: CloudSyncStatus, message: string): void {
    const active = this.getActiveProfile();
    const lastSyncAt = status === 'synced' ? active.lastSyncAt : this.syncState.lastSyncAt;
    if (
      this.syncState.status === status &&
      this.syncState.message === message &&
      this.syncState.lastSyncAt === lastSyncAt
    ) {
      return;
    }
    this.syncState = { status, message, lastSyncAt };
    this.emit();
  }

  private markSynced(profileId: string): void {
    const profile = this.profiles.find((entry) => entry.id === profileId);
    if (!profile) return;
    profile.lastSyncAt = Date.now();
    this.persistRegistry();
  }

  private describeSynced(prefix?: string): string {
    const active = this.getActiveProfile();
    const timeLabel = active.lastSyncAt ? new Date(active.lastSyncAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
    const base =
      this.cloudAdapter.kind === 'local-mirror'
        ? 'Synced to local cloud mirror (no cloud backend configured).'
        : 'Cloud save synced.';
    return `${prefix ? `${prefix} ` : ''}${base}${timeLabel ? ` Last sync ${timeLabel}.` : ''}`;
  }

  private toRecord(profileId: string, envelope: SaveEnvelope, profile: GamerProfile): CloudSaveRecord {
    return {
      profileId,
      updatedAt: envelope.updatedAt,
      data: envelope.data,
      profile: {
        displayName: profile.displayName,
        ...(profile.email ? { email: profile.email } : {}),
      },
    };
  }

  public async syncNow(manual = false): Promise<void> {
    const profile = this.getActiveProfile();
    if (profile.provider !== 'google') {
      this.setStatus('local', 'Guest profile — saves locally on this device. Sign in with Google to enable cloud sync.');
      if (manual) this.emit();
      return;
    }
    if (this.pendingConflict) {
      if (manual) this.emit();
      return;
    }
    if (this.syncInFlight) {
      this.syncQueued = true;
      await this.syncInFlight;
      return;
    }
    if (this.cloudAdapter.kind === 'rest' && !this.getToken(profile.id)) {
      this.setStatus('local', 'Google session expired — sign in with Google again to resume cloud sync.');
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.setStatus('offline', 'Offline — changes are saved locally and will sync when you reconnect.');
      return;
    }

    this.setStatus('syncing', 'Syncing save with cloud…');
    const profileId = profile.id;
    const run = (async (): Promise<void> => {
      try {
        const token = this.getToken(profileId);
        const snapshotBefore = this.readEnvelope(profileId);
        const remote = await this.cloudAdapter.pull(profileId, token);
        if (this.activeProfileId !== profileId) return;

        const localNow = this.readEnvelope(profileId);
        if (localNow && snapshotBefore && localNow.updatedAt !== snapshotBefore.updatedAt) {
          // Local save advanced while the pull was in flight: upload the newest local save.
          await this.cloudAdapter.push(this.toRecord(profileId, localNow, this.getActiveProfileRef()), token);
          this.markSynced(profileId);
          this.setStatus('synced', this.describeSynced());
          return;
        }

        if (!remote && !localNow) {
          this.markSynced(profileId);
          this.setStatus('synced', 'Connected — no save data yet. Progress will sync automatically.');
          return;
        }
        if (remote && !localNow) {
          const envelope: SaveEnvelope = {
            version: 1,
            profileId,
            updatedAt: Number.isFinite(remote.updatedAt) ? remote.updatedAt : Date.now(),
            data: remote.data,
          };
          this.writeEnvelope(profileId, envelope);
          this.markSynced(profileId);
          this.reloadHandler(remote.data);
          this.setStatus('synced', this.describeSynced('Restored cloud save.'));
          return;
        }
        if (!remote && localNow) {
          await this.cloudAdapter.push(this.toRecord(profileId, localNow, this.getActiveProfileRef()), token);
          this.markSynced(profileId);
          this.setStatus('synced', this.describeSynced('Uploaded local save.'));
          return;
        }
        if (remote && localNow) {
          if (stableStringify(remote.data) === stableStringify(localNow.data)) {
            this.markSynced(profileId);
            this.setStatus('synced', this.describeSynced());
            return;
          }
          this.pendingConflict = {
            profileId,
            localUpdatedAt: localNow.updatedAt,
            cloudUpdatedAt: remote.updatedAt,
            localData: localNow.data,
            cloudData: remote.data,
          };
          this.setStatus(
            'conflict',
            'This device save differs from the cloud save. Choose which version to keep.',
          );
          return;
        }
      } catch (error) {
        if (this.activeProfileId !== profileId) return;
        const looksOffline =
          (typeof navigator !== 'undefined' && navigator.onLine === false) ||
          (error instanceof TypeError && !(error instanceof CloudHttpError));
        if (looksOffline) {
          this.setStatus('offline', 'Offline — changes are saved locally and will sync when you reconnect.');
        } else {
          const message = error instanceof Error ? error.message : 'Cloud sync failed.';
          this.setStatus('error', message);
        }
      } finally {
        this.syncInFlight = null;
        if (this.syncQueued) {
          this.syncQueued = false;
          if (!this.pendingConflict) {
            void this.syncNow(false);
          }
        }
      }
    })();
    this.syncInFlight = run;
    await run;
  }

  public async resolveConflict(choice: 'cloud' | 'local'): Promise<void> {
    const conflict = this.pendingConflict;
    if (!conflict) return;
    const profile = this.getActiveProfileRef();
    if (conflict.profileId !== profile.id) {
      this.pendingConflict = null;
      return;
    }
    this.pendingConflict = null;
    if (choice === 'cloud') {
      const envelope: SaveEnvelope = {
        version: 1,
        profileId: profile.id,
        updatedAt: Math.max(Date.now(), conflict.cloudUpdatedAt),
        data: conflict.cloudData,
      };
      this.writeEnvelope(profile.id, envelope);
      this.markSynced(profile.id);
      this.reloadHandler(conflict.cloudData);
      this.setStatus('synced', this.describeSynced('Kept cloud save.'));
      return;
    }

    const localNow = this.readEnvelope(profile.id) ?? {
      version: 1 as const,
      profileId: profile.id,
      updatedAt: conflict.localUpdatedAt,
      data: conflict.localData,
    };
    const updatedEnvelope: SaveEnvelope = {
      version: 1,
      profileId: profile.id,
      updatedAt: Math.max(Date.now(), conflict.localUpdatedAt + 1, conflict.cloudUpdatedAt + 1),
      data: localNow.data,
    };
    this.writeEnvelope(profile.id, updatedEnvelope);
    this.setStatus('syncing', 'Uploading your local save to cloud…');
    try {
      const token = this.getToken(profile.id);
      await this.cloudAdapter.push(this.toRecord(profile.id, updatedEnvelope, profile), token);
      this.markSynced(profile.id);
      this.setStatus('synced', this.describeSynced('Kept local save and uploaded it.'));
    } catch (error) {
      const offline =
        (typeof navigator !== 'undefined' && navigator.onLine === false) ||
        (error instanceof TypeError && !(error instanceof CloudHttpError));
      if (offline) {
        this.setStatus('offline', 'Offline — kept local save; upload will retry when you reconnect.');
      } else {
        const message = error instanceof Error ? error.message : 'Cloud upload failed.';
        this.setStatus('error', message);
      }
    }
  }
}
