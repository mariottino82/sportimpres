import React from 'react';
import { WebTvVideo } from '../../types';
import { X, Calendar, Tag, ExternalLink } from 'lucide-react';
import { extractYoutubeId, getYoutubeEmbedUrl } from '../../utils/youtube';

interface WebTvModalProps {
  video: WebTvVideo | null;
  onClose: () => void;
  onBookForVideo: (video: WebTvVideo) => void;
}

export const WebTvModal: React.FC<WebTvModalProps> = ({ video, onClose, onBookForVideo }) => {
  if (!video) return null;

  const cleanId = extractYoutubeId(video.youtube_id || video.url_youtube) || 'iLNVjQbEXs8';
  const embedUrl = getYoutubeEmbedUrl(cleanId, true);
  const directUrl = video.url_youtube && video.url_youtube.startsWith('http')
    ? video.url_youtube
    : `https://www.youtube.com/watch?v=${cleanId}`;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-slate-900 text-white rounded-2xl shadow-2xl max-w-3xl w-full overflow-hidden border border-slate-800 flex flex-col max-h-[92vh]">
        
        {/* Top bar */}
        <div className="p-3.5 sm:p-4 flex items-center justify-between border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-red-600 animate-pulse shrink-0"></span>
            <span className="text-xs uppercase font-bold text-red-400 truncate">
              Web TV • La Bottega delle Opportunità
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={directUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-slate-400 hover:text-white flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 transition-colors"
              title="Apri direttamente su YouTube"
            >
              <span>YouTube</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <button
              onClick={onClose}
              className="p-1 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              aria-label="Chiudi finestra"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Video Player Embed */}
        <div className="aspect-video bg-black w-full shrink-0">
          <iframe
            src={embedUrl}
            title={video.titolo}
            className="w-full h-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
          />
        </div>

        {/* Details and CTA */}
        <div className="p-4 sm:p-6 space-y-3 sm:space-y-4 overflow-y-auto">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs bg-red-600/20 text-red-300 font-bold px-2.5 py-1 rounded-full border border-red-500/30 flex items-center gap-1.5">
              <Tag className="w-3.5 h-3.5 shrink-0" />
              <span>{video.rubrica}</span>
            </span>

            <span className="text-xs text-slate-400">
              Pubblicato il {new Date(video.data_pubblicazione).toLocaleDateString('it-IT')}
            </span>
          </div>

          <h3 className="text-base sm:text-lg font-bold text-white leading-snug">
            {video.titolo}
          </h3>

          {video.descrizione && (
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed whitespace-pre-line">
              {video.descrizione}
            </p>
          )}

          {video.bando_titolo && (
            <div className="p-3 rounded-xl bg-slate-800/90 border border-slate-700 text-xs">
              <span className="text-sky-400 font-semibold block mb-0.5">Bando collegato:</span>
              <span className="text-white font-bold">{video.bando_titolo}</span>
            </div>
          )}

          {/* Book Appointment CTA */}
          <div className="pt-2 flex items-center justify-between gap-4">
            <button
              onClick={() => {
                onClose();
                onBookForVideo(video);
              }}
              className="flex-1 py-3 px-4 rounded-xl bg-gradient-to-r from-sky-600 to-blue-600 hover:from-sky-500 hover:to-blue-500 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg shadow-sky-600/30 transition-all cursor-pointer"
            >
              <Calendar className="w-4 h-4 shrink-0" />
              <span>Prenota un appuntamento per approfondire questo bando</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
