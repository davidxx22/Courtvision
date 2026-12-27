export function isSavedPreview() {
  return process.env.VERCEL === '1' || process.env.COURTVISION_SAVED_PREVIEW === '1';
}

export function usesHostedFeed() {
  return process.env.VERCEL === '1' && process.env.COURTVISION_SAVED_PREVIEW !== '1';
}
