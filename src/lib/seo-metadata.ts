import { decodeHtmlEntities } from "./utils";

const EBAY_MARKETING_PHRASES = [
  /visit\s+our\s+e[Bb]ay\s+store[^<]*/gi,
  /check\s+out\s+our\s+other\s+(listings|items)[^<]*/gi,
  /see\s+our\s+other\s+(listings|items)[^<]*/gi,
  /payment\s+(via|by|through|with)\s+paypal[^<]*/gi,
  /we\s+accept\s+paypal[^<]*/gi,
  /powered\s+by\s+frooition[^<]*/gi,
  /frooition\.com[^<]*/gi,
  /add\s+to\s+(your\s+)?favourite\s+sellers[^<]*/gi,
  /add\s+to\s+(your\s+)?favorites?[^<]*/gi,
];

/**
 * Extracts a clean plain-text meta description excerpt from WooCommerce/eBay HTML.
 * Strips <style>/<script> blocks, bare CSS rules (e.g. img{max-width:100%}), eBay boilerplate,
 * and raw [/n] newline shortcodes so search snippets read cleanly.
 */
export function stripHtmlToExcerpt(html: string | undefined, maxLength: number = 155): string {
  if (!html) return "";

  let clean = html
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/[a-z0-9#.*_,-]+\s*\{\s*[a-z-]+\s*:\s*[^}]+\}/gi, " ")
    .replace(/<a[^>]*href=["'][^"']*ebay\.(com|co\.uk|ie|com\.au|de|fr)[^"']*["'][^>]*>[\s\S]*?<\/a>/gi, " ")
    .replace(/https?:\/\/(www\.)?ebay\.(com|co\.uk|ie|com\.au|de|fr)[^\s"']*/gi, " ");

  for (const phrase of EBAY_MARKETING_PHRASES) {
    clean = clean.replace(phrase, " ");
  }

  clean = clean
    .replace(/\[\/?(n|nl|br|r)\]/gi, " ")
    .replace(/\\r\\n|\\n|\\r/g, " ")
    .replace(/<[^>]+>/g, " ");

  const decoded = decodeHtmlEntities(clean).replace(/\s+/g, " ").trim();

  if (decoded.length <= maxLength) {
    return decoded;
  }

  const sliced = decoded.slice(0, maxLength - 1);
  const lastSpace = sliced.lastIndexOf(" ");
  const cleanCut = lastSpace >= Math.floor(maxLength * 0.6) ? sliced.slice(0, lastSpace) : sliced;
  return `${cleanCut.trimEnd()}…`;
}

/**
 * Converts a hyphenated URL slug into a readable title-cased fallback label.
 */
export function formatSlugFallbackTitle(slug: string): string {
  return slug
    .split("-")
    .map((word) => (word ? word.charAt(0).toUpperCase() + word.slice(1) : ""))
    .join(" ");
}
