const HTML_CODE_FENCE_REGEX = /^```(?:html)?\s*([\s\S]*?)\s*```$/i;
const HTML_DOCUMENT_REGEX = /(?:<!doctype html>|<html[\s>])[\s\S]*/i;

export function extractHtmlPreviewSource(
  content: string | undefined | null
): string | undefined {
  if (!content) {
    return undefined;
  }

  const trimmed = content.trim();
  const fencedMatch = trimmed.match(HTML_CODE_FENCE_REGEX);
  if (fencedMatch?.[1]) {
    return fencedMatch[1].trim();
  }

  const documentMatch = trimmed.match(HTML_DOCUMENT_REGEX);
  if (documentMatch?.[0]) {
    return documentMatch[0].trim();
  }

  return undefined;
}

export function normalizeHtmlSource(
  content: string | undefined | null
): string {
  if (!content) {
    return "";
  }

  return extractHtmlPreviewSource(content) ?? content.trim();
}

export function isHtmlArtifactSource(
  content: string | undefined | null
): boolean {
  return Boolean(extractHtmlPreviewSource(content));
}
