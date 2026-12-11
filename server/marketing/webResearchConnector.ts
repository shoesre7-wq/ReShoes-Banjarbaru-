import dns from 'node:dns/promises';
import net from 'node:net';
import { GoogleGenAI } from '@google/genai';
import type { MarketingAgentSettings, MarketingResearchSource } from '../../src/types/models.ts';
import { generateId } from '../../src/utils/formatters.ts';

const RESEARCH_MODEL = 'gemini-4-hydrogen';
const URL_FETCH_TIMEOUT_MS = 8_000;
const MAX_HTML_BYTES = 512 * 1024;

export interface WebConnectorStatus {
  ready: boolean;
  status: 'OK' | 'DISABLED_BY_OWNER' | 'UNCONFIGURED';
  provider: string;
  region: string;
  reason: string;
}

export interface WebSearchResult {
  connectorStatus: 'OK' | 'DISABLED_BY_OWNER' | 'UNCONFIGURED' | 'NO_RESULTS' | 'ERROR';
  query: string;
  groundedSummary: string;
  sources: MarketingResearchSource[];
  errorMessage?: string | null;
}

export interface WebOpenResult {
  ok: boolean;
  url: string;
  domain: string | null;
  title: string;
  excerpt: string;
  accessedAt: number;
  verificationStatus: 'VERIFIED' | 'BLOCKED_OR_FAILED';
  errorMessage?: string | null;
}

export interface WebResearchProvider {
  getStatus(settings: MarketingAgentSettings): WebConnectorStatus;
  search(query: string, jobId: string, settings: MarketingAgentSettings): Promise<WebSearchResult>;
  open(url: string, settings: MarketingAgentSettings): Promise<WebOpenResult>;
}

function getGeminiKey(): string {
  return (process.env.GEMINI_API_KEY ?? '').trim();
}

export function isPrivateOrReservedIp(ipRaw: string): boolean {
  const ip = ipRaw.trim().toLowerCase().replace(/^\[|\]$/g, '');
  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split('.').map((n) => Number(n));
    if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true; // 0.0.0.0/8, 10/8, 127/8 loopback
    if (a === 169 && b === 254) return true; // link-local / cloud metadata 169.254.0.0/16
    if (a === 172 && b >= 16 && b <= 31) return true; // RFC1918
    if (a === 192 && b === 168) return true; // RFC1918
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    if (a >= 224) return true; // multicast & reserved
    return false;
  }
  if (version === 6) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // ULA fc00::/7
    if (ip.startsWith('fe80') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) return true; // link-local
    if (ip.startsWith('::ffff:')) {
      const v4 = ip.slice('::ffff:'.length);
      return isPrivateOrReservedIp(v4);
    }
    return false;
  }
  return true;
}

export async function validatePublicResearchUrl(
  rawUrl: string,
  allowedDomains: string[] = []
): Promise<{ ok: true; url: URL; domain: string } | { ok: false; reason: string }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, reason: 'Format URL tidak valid.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, reason: 'Hanya protokol http:// atau https:// publik yang diizinkan.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'URL tidak boleh menyertakan kredensial autentikasi.' };
  }

  const hostname = parsed.hostname.trim().toLowerCase();
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata.google.internal'
  ) {
    return { ok: false, reason: 'Akses ke host lokal/internal diblokir demi keamanan (SSRF Guard).' };
  }

  if (net.isIP(hostname) && isPrivateOrReservedIp(hostname)) {
    return { ok: false, reason: 'Alamat IP privat atau loopback diblokir demi keamanan (SSRF Guard).' };
  }

  if (allowedDomains.length > 0) {
    const allowed = allowedDomains.some((d) => {
      const dom = d.trim().toLowerCase();
      return dom && (hostname === dom || hostname.endsWith(`.${dom}`));
    });
    if (!allowed) {
      return {
        ok: false,
        reason: `Domain "${hostname}" tidak termasuk daftar domain sumber yang diizinkan pada Agent Settings.`,
      };
    }
  }

  if (!net.isIP(hostname)) {
    try {
      const resolved = await dns.lookup(hostname, { all: true });
      if (resolved.length === 0) {
        return { ok: false, reason: `Domain "${hostname}" tidak dapat di-resolve.` };
      }
      for (const entry of resolved) {
        if (isPrivateOrReservedIp(entry.address)) {
          return {
            ok: false,
            reason: `Domain "${hostname}" mengarah ke IP privat/lokal (${entry.address}) dan diblokir.`,
          };
        }
      }
    } catch {
      return { ok: false, reason: `Gagal melakukan DNS lookup untuk "${hostname}".` };
    }
  }

  return { ok: true, url: parsed, domain: hostname };
}

function stripHtmlToText(html: string): { title: string; excerpt: string } {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const title = (titleMatch?.[1] ?? '').replace(/\s+/g, ' ').trim().slice(0, 180) || 'Halaman Web Publik';
  const withoutScripts = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ');
  const text = withoutScripts
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
  return {
    title,
    excerpt: text.slice(0, 900),
  };
}

export class GeminiGroundedWebResearchProvider implements WebResearchProvider {
  getStatus(settings: MarketingAgentSettings): WebConnectorStatus {
    if (!settings.webResearchEnabled || settings.searchProvider === 'DISABLED') {
      return {
        ready: false,
        status: 'DISABLED_BY_OWNER',
        provider: 'Disabled by Owner',
        region: settings.marketRegion,
        reason: 'Web research dinonaktifkan pada Agent Settings.',
      };
    }
    if (!getGeminiKey()) {
      return {
        ready: false,
        status: 'UNCONFIGURED',
        provider: 'Gemini Google Search Grounding',
        region: settings.marketRegion,
        reason: 'GEMINI_API_KEY belum diatur di server. Analisa tetap berjalan dari data internal database.',
      };
    }
    return {
      ready: true,
      status: 'OK',
      provider: 'Gemini Google Search Grounding',
      region: settings.marketRegion,
      reason: 'Konektor riset web aktif dengan pencatatan URL & timestamp akses.',
    };
  }

  async search(query: string, jobId: string, settings: MarketingAgentSettings): Promise<WebSearchResult> {
    const status = this.getStatus(settings);
    if (!status.ready) {
      return {
        connectorStatus: status.status,
        query,
        groundedSummary: '',
        sources: [],
        errorMessage: status.reason,
      };
    }

    const apiKey = getGeminiKey();
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const domainFilterNote =
      settings.allowedSourceDomains.length > 0
        ? `Prioritaskan sumber dari domain berikut bila relevan: ${settings.allowedSourceDomains.join(', ')}.`
        : '';

    try {
      const response = await ai.models.generateContent({
        model: RESEARCH_MODEL,
        contents: `Lakukan riset pasar & kompetitor yang terverifikasi untuk layanan cuci dan restorasi sepatu (shoe care & repair) ReShoes di wilayah "${settings.marketRegion}".
Topik pencarian: ${query}
${domainFilterNote}
ATURAN KERAS:
- Laporkan HANYA fakta yang benar-benar ditemukan pada hasil pencarian web Google Search.
- Jangan menebak atau mengarang nama kompetitor, harga, atau volume pencarian jika tidak ditemukan di halaman sumber.
- Jika informasi harga/kompetitor lokal tidak ditemukan secara spesifik, nyatakan secara eksplisit bahwa data perlu verifikasi lapangan Owner.
- Ringkas temuan dalam Bahasa Indonesia yang jelas dan faktual.`,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      const accessedAt = Date.now();
      const groundedSummary = (response.text ?? '').trim();
      const rawChunks = (
        response.candidates?.[0]?.groundingMetadata as
          | { groundingChunks?: Array<{ web?: { uri?: string; title?: string } }> }
          | undefined
      )?.groundingChunks;

      const seenUrls = new Set<string>();
      const sources: MarketingResearchSource[] = [];

      if (Array.isArray(rawChunks)) {
        for (const ch of rawChunks) {
          const uri = (ch.web?.uri ?? '').trim();
          const title = (ch.web?.title ?? '').trim() || uri;
          if (!uri || seenUrls.has(uri)) continue;
          seenUrls.add(uri);

          let domain: string | null = null;
          let domainAllowed = true;
          try {
            const parsed = new URL(uri);
            domain = parsed.hostname.toLowerCase();
            if (settings.allowedSourceDomains.length > 0) {
              domainAllowed = settings.allowedSourceDomains.some(
                (d) => domain === d || domain!.endsWith(`.${d}`)
              );
            }
          } catch {
            domain = null;
          }

          sources.push({
            id: generateId('msrc'),
            jobId,
            sourceType: 'WEB_SEARCH',
            title: title.slice(0, 180),
            url: uri,
            domain,
            snippet: groundedSummary.slice(0, 360) || 'Ditemukan melalui Google Search grounding.',
            accessedAt,
            verificationStatus: domainAllowed ? 'REACHABLE' : 'UNVERIFIED',
            trustTier:
              domain && (domain.endsWith('.go.id') || domain.includes('bps.') || domain.includes('google.'))
                ? 'OFFICIAL_MARKET'
                : 'GENERAL_WEB',
            relevanceNotes: domainAllowed
              ? 'Hasil grounding Google Search pada sesi riset ini.'
              : 'Domain berada di luar allowlist yang dipilih Owner.',
          });
        }
      }

      if (sources.length === 0 && !groundedSummary) {
        return {
          connectorStatus: 'NO_RESULTS',
          query,
          groundedSummary: '',
          sources: [],
          errorMessage: 'Pencarian web tidak mengembalikan sumber yang dapat dikutip.',
        };
      }

      return {
        connectorStatus: 'OK',
        query,
        groundedSummary,
        sources,
        errorMessage: null,
      };
    } catch (err) {
      return {
        connectorStatus: 'ERROR',
        query,
        groundedSummary: '',
        sources: [],
        errorMessage: err instanceof Error ? err.message : 'Gagal mengakses layanan pencarian web.',
      };
    }
  }

  async open(rawUrl: string, settings: MarketingAgentSettings): Promise<WebOpenResult> {
    const accessedAt = Date.now();
    const validation = await validatePublicResearchUrl(rawUrl, settings.allowedSourceDomains);
    if (!validation.ok) {
      return {
        ok: false,
        url: rawUrl.trim(),
        domain: null,
        title: 'URL Ditolak',
        excerpt: '',
        accessedAt,
        verificationStatus: 'BLOCKED_OR_FAILED',
        errorMessage: validation.reason,
      };
    }

    try {
      const response = await fetch(validation.url.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(URL_FETCH_TIMEOUT_MS),
        headers: {
          'User-Agent': 'ReShoes-Marketing-Research/1.0 (+owner-verified)',
          Accept: 'text/html,text/plain;q=0.9',
        },
      });

      if (response.status >= 300 && response.status < 400) {
        return {
          ok: false,
          url: validation.url.toString(),
          domain: validation.domain,
          title: 'Redirect Terdeteksi',
          excerpt: '',
          accessedAt,
          verificationStatus: 'BLOCKED_OR_FAILED',
          errorMessage: `URL melakukan redirect (${response.status}); masukkan URL tujuan final secara langsung demi keamanan SSRF.`,
        };
      }

      if (!response.ok) {
        return {
          ok: false,
          url: validation.url.toString(),
          domain: validation.domain,
          title: `HTTP ${response.status}`,
          excerpt: '',
          accessedAt,
          verificationStatus: 'BLOCKED_OR_FAILED',
          errorMessage: `Situs mengembalikan status HTTP ${response.status}.`,
        };
      }

      const buffer = await response.arrayBuffer();
      const sliced = buffer.byteLength > MAX_HTML_BYTES ? buffer.slice(0, MAX_HTML_BYTES) : buffer;
      const htmlText = new TextDecoder('utf-8', { fatal: false }).decode(sliced);
      const { title, excerpt } = stripHtmlToText(htmlText);

      return {
        ok: true,
        url: validation.url.toString(),
        domain: validation.domain,
        title,
        excerpt: excerpt || '(Halaman dapat diakses, namun tidak ada teks paragraf yang terbaca.)',
        accessedAt,
        verificationStatus: 'VERIFIED',
        errorMessage: null,
      };
    } catch (err) {
      return {
        ok: false,
        url: validation.url.toString(),
        domain: validation.domain,
        title: 'Gagal Mengakses URL',
        excerpt: '',
        accessedAt,
        verificationStatus: 'BLOCKED_OR_FAILED',
        errorMessage: err instanceof Error ? err.message : 'Timeout atau koneksi gagal.',
      };
    }
  }
}

export const defaultWebResearchProvider: WebResearchProvider = new GeminiGroundedWebResearchProvider();
