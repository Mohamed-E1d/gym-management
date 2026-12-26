import { BOXING_JPG, CLASS_JPG, HERO_JPG, PT_JPG } from '@/lib/image-data';
import { README_HOME_JPG, README_PT_JPG } from '@/lib/readme-screenshots';

const IMAGES: Record<string, string> = {
  'hero.jpg': HERO_JPG,
  'class.jpg': CLASS_JPG,
  'boxing.jpg': BOXING_JPG,
  'pt.jpg': PT_JPG,
  'readme-home.jpg': README_HOME_JPG,
  'readme-pt.jpg': README_PT_JPG,
};

export function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  return params.then(({ name }) => {
    const data = IMAGES[name];
    if (!data) return new Response('Not found', { status: 404 });
    return new Response(Buffer.from(data, 'base64'), {
      headers: {
        'Content-Type': 'image/jpeg',
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  });
}
