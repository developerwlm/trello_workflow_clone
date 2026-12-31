// Sliding-window in-memory tracker for explainable threat detection signals
const actorActivityBuckets = new Map();

const WINDOW_MS = 15 * 60 * 1000;

function getOrCreateBucket(actorKey) {
  const now = Date.now();
  let bucket = actorActivityBuckets.get(actorKey);
  if (!bucket || now - bucket.windowStart > WINDOW_MS) {
    bucket = {
      windowStart: now,
      failedAuth: 0,
      deniedRequests: 0,
      exports: 0,
      docDownloads: 0,
      searchRequests: 0,
      uploadFailures: 0,
      seenIps: new Set(),
    };
    actorActivityBuckets.set(actorKey, bucket);
  }
  return bucket;
}

export function trackActorSignal(actorKey, type, ip = '') {
  if (!actorKey) return { recentFailureCount: 0, burstTriggered: false, newIpObserved: false };
  const bucket = getOrCreateBucket(String(actorKey));

  let newIpObserved = false;
  if (ip) {
    if (bucket.seenIps.size > 0 && !bucket.seenIps.has(ip)) {
      newIpObserved = true;
    }
    bucket.seenIps.add(ip);
  }

  if (type === 'failed_auth') bucket.failedAuth += 1;
  if (type === 'denied') bucket.deniedRequests += 1;
  if (type === 'export') bucket.exports += 1;
  if (type === 'doc_download') bucket.docDownloads += 1;
  if (type === 'search') bucket.searchRequests += 1;
  if (type === 'upload_failure') bucket.uploadFailures += 1;

  return {
    failedAuth: bucket.failedAuth,
    deniedRequests: bucket.deniedRequests,
    exports: bucket.exports,
    docDownloads: bucket.docDownloads,
    searchRequests: bucket.searchRequests,
    uploadFailures: bucket.uploadFailures,
    recentFailureCount: bucket.failedAuth + bucket.deniedRequests + bucket.uploadFailures,
    newIpObserved,
  };
}

export function getSuspiciousActivitySnapshot() {
  const now = Date.now();
  const activeActors = [];
  for (const [key, bucket] of actorActivityBuckets.entries()) {
    if (now - bucket.windowStart > WINDOW_MS) {
      actorActivityBuckets.delete(key);
      continue;
    }
    if (
      bucket.failedAuth >= 2 ||
      bucket.deniedRequests >= 2 ||
      bucket.exports >= 5 ||
      bucket.docDownloads >= 20
    ) {
      activeActors.push({
        actorKey: key,
        failedAuth: bucket.failedAuth,
        deniedRequests: bucket.deniedRequests,
        exports: bucket.exports,
        docDownloads: bucket.docDownloads,
        distinctIps: bucket.seenIps.size,
      });
    }
  }
  return activeActors;
}

export default {
  trackActorSignal,
  getSuspiciousActivitySnapshot,
};
