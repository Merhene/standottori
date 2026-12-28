import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { listGalleryImages } from '../lib/content';
import { isSupabaseConfigured, publicImageUrl } from '../lib/supabase';
import type { GalleryCoverSlot, GalleryImage } from '../lib/types';
import './Gallery.css';

interface CoverUrls {
  book: string | null;
  flash: string | null;
}

const EMPTY_COVERS: CoverUrls = { book: null, flash: null };

function coverUrlForSlot(images: GalleryImage[], slot: GalleryCoverSlot): string | null {
  const match = images.find((img) => img.title === slot);
  if (!match?.storage_path) return null;
  const url = publicImageUrl(match.storage_path);
  return url || null;
}

interface CoverMediaProps {
  image: string | null;
  imageClassName: string;
  placeholderClassName: string;
  onFailed?: () => void;
}

function CoverMedia({ image, imageClassName, placeholderClassName, onFailed }: CoverMediaProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [image]);

  if (!image || failed) {
    return <div className={placeholderClassName} aria-hidden="true" />;
  }

  return (
    <img
      className={imageClassName}
      src={image}
      alt=""
      draggable={false}
      onError={() => {
        setFailed(true);
        onFailed?.();
      }}
    />
  );
}

interface GallerySectionProps {
  image: string | null;
  title: string;
  link: string;
  onSelect: (payload: ExpandPayload) => void;
  dismissed: boolean;
}

export interface ExpandPayload {
  image: string | null;
  title: string;
  link: string;
  rect: DOMRect;
}

type ExpandPhase = 'start' | 'fill' | 'plunge' | 'void';

function GallerySection({ image, title, link, onSelect, dismissed }: GallerySectionProps) {
  const panelRef = useRef<HTMLButtonElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [image]);

  const displayImage = failed ? null : image;

  return (
    <button
      ref={panelRef}
      type="button"
      className={`gallery-hub__panel ${dismissed ? 'is-dismissed' : ''}`}
      aria-label={title}
      onClick={() => {
        const el = panelRef.current;
        if (!el) return;
        onSelect({ image: displayImage, title, link, rect: el.getBoundingClientRect() });
      }}
    >
      <CoverMedia
        image={displayImage}
        imageClassName="gallery-hub__image"
        placeholderClassName="gallery-hub__placeholder"
        onFailed={() => setFailed(true)}
      />
      <div className="gallery-hub__scrim" aria-hidden="true" />
      <div className="gallery-hub__label">
        <h2 className="gallery-hub__title">{title}</h2>
      </div>
    </button>
  );
}

interface ExpandLayerProps {
  payload: ExpandPayload;
  onDone: () => void;
}

/** Fill screen → hard zoom into black ink → void → navigate */
function ExpandLayer({ payload, onDone }: ExpandLayerProps) {
  const [phase, setPhase] = useState<ExpandPhase>('start');
  const doneRef = useRef(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => {
      requestAnimationFrame(() => setPhase('fill'));
    });
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    if (phase === 'fill') {
      const t = window.setTimeout(() => setPhase('plunge'), 420);
      return () => window.clearTimeout(t);
    }
    if (phase === 'plunge') {
      const t = window.setTimeout(() => setPhase('void'), 780);
      return () => window.clearTimeout(t);
    }
    if (phase === 'void') {
      const t = window.setTimeout(() => {
        if (doneRef.current) return;
        doneRef.current = true;
        onDone();
      }, 180);
      return () => window.clearTimeout(t);
    }
  }, [phase, onDone]);

  const { rect } = payload;
  const filled = phase !== 'start';

  return (
    <div
      className={`gallery-expand is-${phase}`}
      style={
        filled
          ? undefined
          : {
              top: rect.top,
              left: rect.left,
              width: rect.width,
              height: rect.height,
            }
      }
      aria-hidden="true"
    >
      <CoverMedia
        image={payload.image}
        imageClassName="gallery-expand__image"
        placeholderClassName="gallery-expand__placeholder"
      />
      <div className="gallery-expand__ink" />
      <div className="gallery-expand__void" />
      <p className={`gallery-expand__title ${phase === 'fill' || phase === 'plunge' ? 'is-in' : ''}`}>
        {payload.title}
      </p>
    </div>
  );
}

export default function Gallery() {
  const navigate = useNavigate();
  const [expand, setExpand] = useState<ExpandPayload | null>(null);
  const [covers, setCovers] = useState<CoverUrls>(EMPTY_COVERS);
  const requestIdRef = useRef(0);

  useEffect(() => {
    const requestId = ++requestIdRef.current;

    const loadCovers = async () => {
      if (!isSupabaseConfigured) {
        if (requestId !== requestIdRef.current) return;
        setCovers(EMPTY_COVERS);
        return;
      }

      try {
        const images = await listGalleryImages('cover');
        if (requestId !== requestIdRef.current) return;
        setCovers({
          book: coverUrlForSlot(images, 'book'),
          flash: coverUrlForSlot(images, 'flash'),
        });
      } catch {
        if (requestId !== requestIdRef.current) return;
        setCovers(EMPTY_COVERS);
      }
    };

    void loadCovers();

    return () => {
      requestIdRef.current += 1;
    };
  }, []);

  const handleSelect = (payload: ExpandPayload) => {
    if (expand) return;

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      navigate(payload.link, { state: { galleryEnter: true } });
      return;
    }

    setExpand(payload);
  };

  const handleExpandDone = useCallback(() => {
    if (!expand) return;
    navigate(expand.link, { state: { galleryEnter: true } });
  }, [expand, navigate]);

  return (
    <div className={`gallery-hub ${expand ? 'is-expanding' : ''}`}>
      <GallerySection
        image={covers.book}
        title="Book"
        link="/gallery/book"
        onSelect={handleSelect}
        dismissed={!!expand && expand.link !== '/gallery/book'}
      />
      <GallerySection
        image={covers.flash}
        title="Flash"
        link="/gallery/flash"
        onSelect={handleSelect}
        dismissed={!!expand && expand.link !== '/gallery/flash'}
      />

      {expand && (
        <ExpandLayer
          key={`${expand.link}:${expand.image ?? 'placeholder'}`}
          payload={expand}
          onDone={handleExpandDone}
        />
      )}
    </div>
  );
}
