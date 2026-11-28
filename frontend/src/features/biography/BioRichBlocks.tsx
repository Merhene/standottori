import { sanitizeBioHtml } from './bioContent';
import './BioRichBlocks.css';

interface BioRichBlocksProps {
  blocks: string[];
}

/** Renders sanitized biography HTML blocks (one top-level element each). */
export default function BioRichBlocks({ blocks }: BioRichBlocksProps) {
  return (
    <>
      {blocks.map((block, index) => (
        <div
          key={index}
          className="bio-rich mt-5 first:mt-0"
          dangerouslySetInnerHTML={{ __html: sanitizeBioHtml(block) }}
        />
      ))}
    </>
  );
}
