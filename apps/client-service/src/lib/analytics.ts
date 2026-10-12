import { getApiBaseUrl } from './api/client';

export interface AnalyticsEventPayload {
  event_name: str;
  event_type?: 'TRACK' | 'PAGE' | 'SCREEN' | 'IDENTIFY';
  properties?: Record<string, any>;
  context?: Record<string, any>;
  anonymous_id?: string;
  session_id?: string;
  tenant_id?: string;
  idempotency_key?: string;
  timestamp?: string;
}

type str = string;

const SENSITIVE_KEYS = ['password', 'token', 'secret', 'card', 'cvv', 'auth', 'cookie'];

function scrubSensitiveData(obj: Record<string, any>): Record<string, any> {
  const clean: Record<string, any> = {};
  for (const [key, val] of Object.entries(obj)) {
    const lowerKey = key.toLowerCase();
    if (SENSITIVE_KEYS.some((sensitive) => lowerKey.includes(sensitive))) {
      clean[key] = '[REDACTED]';
    } else if (val && typeof val === 'object' && !Array.isArray(val)) {
      clean[key] = scrubSensitiveData(val);
    } else {
      clean[key] = val;
    }
  }
  return clean;
}

class AnalyticsTracker {
  private buffer: AnalyticsEventPayload[] = [];
  private flushTimer: NodeJS.Timeout | null = null;
  private anonymousId: string = '';
  private sessionId: string = '';
  private activeTenantId: string | null = null;
  private isInitialized = false;

  constructor() {
    if (typeof window !== 'undefined') {
      this.init();
    }
  }

  public init() {
    if (this.isInitialized || typeof window === 'undefined') return;

    // 1. Get or create anonymous ID
    let anonId = localStorage.getItem('learniox_anon_id');
    if (!anonId) {
      anonId = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `anon_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
      localStorage.setItem('learniox_anon_id', anonId);
    }
    this.anonymousId = anonId;

    // 2. Get or create session ID (sliding window 30 mins)
    const sessionExpiry = sessionStorage.getItem('learniox_session_exp');
    const now = Date.now();
    let sessId = sessionStorage.getItem('learniox_session_id');

    if (!sessId || !sessionExpiry || Number(sessionExpiry) < now) {
      sessId = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `sess_${now}_${Math.random().toString(36).substring(2, 9)}`;
      sessionStorage.setItem('learniox_session_id', sessId);
    }
    // Refresh expiry
    sessionStorage.setItem('learniox_session_exp', String(now + 30 * 60 * 1000));
    this.sessionId = sessId;

    // 3. Register lifecycle flushes
    window.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        this.flush(true);
      }
    });

    window.addEventListener('beforeunload', () => {
      this.flush(true);
    });

    // 4. Start periodic flush timer (every 5 seconds)
    this.flushTimer = setInterval(() => {
      this.flush(false);
    }, 5000);

    this.isInitialized = true;
  }

  public setTenantId(tenantId: string | null) {
    this.activeTenantId = tenantId;
  }

  public track(
    eventName: string,
    properties: Record<string, any> = {},
    options?: {
      tenantId?: string;
      eventType?: 'TRACK' | 'PAGE' | 'SCREEN' | 'IDENTIFY';
      idempotencyKey?: string;
    }
  ) {
    if (typeof window === 'undefined') return;
    this.init();

    const cleanProperties = scrubSensitiveData(properties);

    const context = {
      user_agent: navigator.userAgent,
      language: navigator.language,
      screen_width: window.innerWidth,
      screen_height: window.innerHeight,
      page_url: window.location.href,
      path: window.location.pathname,
      referrer: document.referrer || '',
    };

    const event: AnalyticsEventPayload = {
      event_name: eventName,
      event_type: options?.eventType || 'TRACK',
      properties: cleanProperties,
      context,
      anonymous_id: this.anonymousId,
      session_id: this.sessionId,
      tenant_id: options?.tenantId || this.activeTenantId || undefined,
      idempotency_key: options?.idempotencyKey,
      timestamp: new Date().toISOString(),
    };

    this.buffer.push(event);

    // Flush immediately if buffer exceeds threshold
    if (this.buffer.length >= 10) {
      this.flush(false);
    }
  }

  public page(pageName: string, properties: Record<string, any> = {}) {
    this.track(`page_viewed_${pageName}`, { page_name: pageName, ...properties }, { eventType: 'PAGE' });
  }

  public flush(useBeacon = false) {
    if (this.buffer.length === 0 || typeof window === 'undefined') return;

    const eventsToSend = [...this.buffer];
    this.buffer = [];

    const endpoint = `${getApiBaseUrl()}/analytics/events`;
    const payload = JSON.stringify({ events: eventsToSend });

    if (useBeacon && typeof navigator.sendBeacon === 'function') {
      try {
        const blob = new Blob([payload], { type: 'application/json' });
        navigator.sendBeacon(endpoint, blob);
        return;
      } catch (err) {
        // Fallback to fetch keepalive
      }
    }

    const token = localStorage.getItem('access_token');
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    fetch(endpoint, {
      method: 'POST',
      headers,
      body: payload,
      keepalive: useBeacon,
    }).catch((err) => {
      // If network fails, re-queue up to 20 events in buffer
      this.buffer = [...eventsToSend.slice(-20), ...this.buffer];
    });
  }
}

export const analytics = new AnalyticsTracker();
