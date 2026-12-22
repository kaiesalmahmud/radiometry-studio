import katex from 'katex';
import type { Plugin } from 'vite';

/**
 * Turns every tex`...` in the source into a MathML string at build time.
 * Browsers draw MathML themselves, so the app needs no math library and no math fonts.
 */
export function texPlugin(): Plugin {
  return {
    name: 'tex-to-mathml',
    enforce: 'pre',
    transform(code, id) {
      if (!/\.tsx?$/.test(id) || !code.includes('tex`')) return null;
      const out = code.replace(/\btex`([^`]*)`/g, (_, source: string) => {
        const html = katex.renderToString(source, { output: 'mathml', throwOnError: true, strict: false });
        const math = html
          .replace(/^<span class="katex">|<\/span>$/g, '')
          .replace(/<annotation[^>]*>[\s\S]*?<\/annotation>/, '')
          .replace(/<\/?semantics>/g, '');
        return JSON.stringify(math);
      });
      return { code: out, map: null };
    },
  };
}
