/**
 * Utility per estrazione ID e gestione miniature/embed YouTube
 * Supporta Shorts, video standard (watch?v=), link brevi youtu.be, embed e live.
 */

export function extractYoutubeId(input: string | undefined | null): string {
  if (!input) return '';
  const trimmed = input.trim();

  // Se è già un ID valido da 11 caratteri
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }

  // YouTube Shorts: /shorts/ID
  const shortsMatch = trimmed.match(/\/shorts\/([a-zA-Z0-9_-]{11})/);
  if (shortsMatch && shortsMatch[1]) return shortsMatch[1];

  // Watch URL standard: ?v=ID o &v=ID
  const vMatch = trimmed.match(/[?&]v=([a-zA-Z0-9_-]{11})/);
  if (vMatch && vMatch[1]) return vMatch[1];

  // Youtu.be short link: youtu.be/ID
  const youtuBeMatch = trimmed.match(/youtu\.be\/([a-zA-Z0-9_-]{11})/);
  if (youtuBeMatch && youtuBeMatch[1]) return youtuBeMatch[1];

  // Embed URL: /embed/ID
  const embedMatch = trimmed.match(/\/embed\/([a-zA-Z0-9_-]{11})/);
  if (embedMatch && embedMatch[1]) return embedMatch[1];

  // Live URL: /live/ID
  const liveMatch = trimmed.match(/\/live\/([a-zA-Z0-9_-]{11})/);
  if (liveMatch && liveMatch[1]) return liveMatch[1];

  // Fallback pattern generico
  const genericMatch = trimmed.match(/(?:[\/=])([a-zA-Z0-9_-]{11})(?:[?&#/]|$)/);
  if (genericMatch && genericMatch[1]) return genericMatch[1];

  return trimmed;
}

/**
 * Restituisce l'URL del fermo immagine (anteprima freeze-frame) del video YouTube
 */
export function getYoutubeThumbnail(input: string | undefined | null): string {
  const id = extractYoutubeId(input);
  if (!id) {
    return 'https://images.unsplash.com/photo-1557804506-669a67965ba0?w=800&auto=format&fit=crop&q=80';
  }
  return `https://img.youtube.com/vi/${id}/hqdefault.jpg`;
}

/**
 * Restituisce l'URL per l'iframe player YouTube privacy-enhanced
 */
export function getYoutubeEmbedUrl(input: string | undefined | null, autoplay = true): string {
  const id = extractYoutubeId(input);
  const cleanId = id || 'iLNVjQbEXs8';
  return `https://www.youtube-nocookie.com/embed/${cleanId}?autoplay=${autoplay ? 1 : 0}&rel=0&modestbranding=1`;
}

/**
 * Rileva se un URL YouTube è uno Short (formato verticale 9:16)
 */
export function isYoutubeShortsUrl(input: string | undefined | null): boolean {
  if (!input) return false;
  return /youtube\.com\/shorts\//i.test(input.trim());
}

/**
 * Restituisce il formato effettivo del video ('ORIZZONTALE' 16:9 o 'VERTICALE' 9:16).
 * Rispetta il valore esplicito salvato nel CRM; per record storici senza formato deduce dagli URL /shorts/.
 */
export function getVideoFormato(video?: { formato?: string | null; url_youtube?: string | null } | null): 'ORIZZONTALE' | 'VERTICALE' {
  if (!video) return 'ORIZZONTALE';
  const f = (video.formato || '').toUpperCase().trim();
  if (f === 'VERTICALE' || f === '9:16' || f === 'REEL') return 'VERTICALE';
  if (f === 'ORIZZONTALE' || f === '16:9' || f === 'VIDEO') return 'ORIZZONTALE';
  return isYoutubeShortsUrl(video.url_youtube) ? 'VERTICALE' : 'ORIZZONTALE';
}
