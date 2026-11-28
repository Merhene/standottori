import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import ZoomReveal from '../components/ZoomReveal';
import ScrollMarquee from '../components/ScrollMarquee';
import BioRichBlocks from '../features/biography/BioRichBlocks';
import { normalizeBioHtml, splitBioBlocks } from '../features/biography/bioContent';
import { isSupabaseConfigured, publicImageUrl } from '../lib/supabase';
import { getBiography, listGalleryImages, localizedBiographyText } from '../lib/content';
import type { Biography as BiographyContent } from '../lib/types';

// Static fallbacks shown until the admin uploads their own images
const FALLBACK_IMAGE_TOP = '/images/ausse.png';
const FALLBACK_IMAGE_BOTTOM = '/images/merhene.png';
const FALLBACK_MARQUEE = ['/images/ausse.png', '/images/merhene.png'];

export default function Biography() {
  const { t, i18n } = useTranslation();
  const [bio, setBio] = useState<BiographyContent | null>(null);
  const [marqueeImages, setMarqueeImages] = useState<string[]>(FALLBACK_MARQUEE);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    getBiography()
      .then(setBio)
      .catch(() => {
        // Content unavailable: the fallback text below is shown instead
      });
    listGalleryImages('biography')
      .then((images) => {
        if (images.length > 0) {
          setMarqueeImages(images.map((image) => publicImageUrl(image.storage_path)));
        }
      })
      .catch(() => {
        // Carousel unavailable: the static fallback images are shown instead
      });
  }, []);

  const title = localizedBiographyText(bio, i18n.language, 'title') || 'Standottori';
  const imageTop = bio?.image_top_path ? publicImageUrl(bio.image_top_path) : FALLBACK_IMAGE_TOP;
  const imageBottom = bio?.image_bottom_path
    ? publicImageUrl(bio.image_bottom_path)
    : FALLBACK_IMAGE_BOTTOM;
  const body = localizedBiographyText(bio, i18n.language, 'content');
  const blocks = body
    ? splitBioBlocks(normalizeBioHtml(body))
    : [`<p>${t('biography.coming_soon')}</p>`];

  // Quincunx distribution: first chunk next to the left image, middle chunk
  // full-width, last chunk next to the right image. Top and bottom are
  // always fed first so both image rows have text whenever possible.
  const total = blocks.length;
  const topCount = Math.ceil(total / 3);
  const bottomCount = total >= 2 ? Math.ceil((total - topCount) / 2) : 0;
  const topBlocks = blocks.slice(0, topCount);
  const middleBlocks = blocks.slice(topCount, total - bottomCount);
  const bottomBlocks = blocks.slice(total - bottomCount);

  // Same lift for both photos: soft depth in light mode, clearer edge in dark
  // (default shadow-lg is almost invisible on #171717).
  const bioImageClass =
    'w-full md:w-5/12 shrink-0 rounded-lg object-cover ' +
    'ring-1 ring-[#171617]/12 shadow-[0_14px_36px_rgba(23,22,23,0.16)] ' +
    'dark:ring-white/14 dark:shadow-[0_18px_48px_rgba(0,0,0,0.65),0_0_0_1px_rgba(255,255,255,0.06)]';

  return (
    <ZoomReveal
      backgroundSrc="/images/tattoingStan.png"
      backgroundAlt="Stan tattooing"
      logoSrc="/images/logotrans-cutout.png"
      logoLightSrc="/images/logotrans-wht-cutout.png"
      neonSrc="/images/logoneon.png"
      lightSrc="/images/logocreuse2.png"
    >
      <div className="max-w-6xl mx-auto">
        <h1 className="text-3xl md:text-5xl font-bold text-[#171617] dark:text-white mb-10 md:mb-14">
          {title}
        </h1>

        {/* Row 1: image left / text right */}
        <section className="flex flex-col md:flex-row items-center gap-8 md:gap-14">
          <img
            src={imageTop}
            alt="Stan Ottori - tatouage"
            loading="lazy"
            className={bioImageClass}
          />
          <div className="flex-1">
            <BioRichBlocks blocks={topBlocks} />
          </div>
        </section>

        {/* Middle: full-width text */}
        {middleBlocks.length > 0 && (
          <section className="mt-14 md:mt-20">
            <BioRichBlocks blocks={middleBlocks} />
          </section>
        )}

        {/* Scroll-driven carousels: top row slides right, bottom row slides left */}
        <section className="mt-14 md:mt-20 flex flex-col gap-4">
          <ScrollMarquee images={marqueeImages} direction="right" />
          <ScrollMarquee images={[...marqueeImages].reverse()} direction="left" />
        </section>

        {/* Row 2: text left / image right */}
        <section className="mt-14 md:mt-20 flex flex-col-reverse md:flex-row items-center gap-8 md:gap-14">
          {bottomBlocks.length > 0 && (
            <div className="flex-1">
              <BioRichBlocks blocks={bottomBlocks} />
            </div>
          )}
          <img
            src={imageBottom}
            alt="Stan Ottori - flash"
            loading="lazy"
            className={bioImageClass}
          />
        </section>
      </div>
    </ZoomReveal>
  );
}
