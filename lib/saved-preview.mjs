export const savedPreviewDate = '2026-12-26';

export function isSavedPreview() {
  return process.env.VERCEL === '1' || process.env.COURTVISION_SAVED_PREVIEW === '1';
}
