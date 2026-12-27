import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { STUDENT_WORK_BUCKET, isStudentWorkRef, studentWorkPath } from '@/lib/studentWork';

// Cache for signed URLs to avoid redundant requests
const urlCache = new Map<string, { url: string; expiresAt: number }>();

const needsSigning = (url: string) => url.includes('question-images') || isStudentWorkRef(url);

// Get a signed URL, using cache if available and not expired
export const getSignedUrl = async (originalUrl: string): Promise<string> => {
  if (!needsSigning(originalUrl)) return originalUrl;
  const result = await getSignedUrls([originalUrl]);
  return result[originalUrl] || originalUrl;
};

// Get multiple signed URLs in a single request
export const getSignedUrls = async (originalUrls: string[]): Promise<Record<string, string>> => {
  const result: Record<string, string> = {};
  const urlsToFetch: string[] = [];

  // Check cache first
  for (const url of originalUrls) {
    if (!needsSigning(url)) {
      result[url] = url;
      continue;
    }

    const cached = urlCache.get(url);
    if (cached && cached.expiresAt > Date.now() + 5 * 60 * 1000) {
      result[url] = cached.url;
    } else {
      urlsToFetch.push(url);
    }
  }

  if (urlsToFetch.length === 0) {
    return result;
  }

  // Private student work: signed directly with the user's session, so storage RLS decides who may see it
  const studentRefs = urlsToFetch.filter(isStudentWorkRef);
  if (studentRefs.length > 0) {
    const { data, error } = await supabase.storage
      .from(STUDENT_WORK_BUCKET)
      .createSignedUrls(studentRefs.map(studentWorkPath), 3600);
    if (error) console.error('Failed to sign student work:', error);
    studentRefs.forEach((ref, i) => {
      const signedUrl = data?.[i]?.signedUrl;
      if (signedUrl) {
        result[ref] = signedUrl;
        urlCache.set(ref, { url: signedUrl, expiresAt: Date.now() + 55 * 60 * 1000 });
      }
    });
  }

  const publicUrls = urlsToFetch.filter((url) => !isStudentWorkRef(url));
  if (publicUrls.length === 0) {
    return result;
  }

  try {
    const { data, error } = await supabase.functions.invoke('get-signed-url', {
      body: { paths: publicUrls },
    });

    if (error) throw error;

    for (const [originalUrl, signedUrl] of Object.entries(data.signedUrls || {})) {
      if (typeof signedUrl === 'string') {
        result[originalUrl] = signedUrl;
        urlCache.set(originalUrl, {
          url: signedUrl,
          expiresAt: Date.now() + 55 * 60 * 1000,
        });
      }
    }
  } catch (error) {
    console.error('Failed to get signed URLs:', error);
    // Return original URLs as fallback
    for (const url of publicUrls) {
      if (!result[url]) result[url] = url;
    }
  }

  return result;
};

// Hook for a single signed URL
export const useSignedUrl = (originalUrl: string | undefined) => {
  const [signedUrl, setSignedUrl] = useState<string | undefined>(originalUrl);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!originalUrl) {
      setSignedUrl(undefined);
      return;
    }

    if (!needsSigning(originalUrl)) {
      setSignedUrl(originalUrl);
      return;
    }

    setLoading(true);
    getSignedUrl(originalUrl)
      .then(setSignedUrl)
      .finally(() => setLoading(false));
  }, [originalUrl]);

  return { signedUrl, loading };
};

// Hook for multiple signed URLs
export const useSignedUrls = (originalUrls: string[] | undefined) => {
  const [signedUrls, setSignedUrls] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  // Safely handle undefined or null arrays
  const safeUrls = originalUrls ?? [];
  const urlsKey = safeUrls.join(',');

  const refresh = useCallback(async () => {
    if (safeUrls.length === 0) {
      setSignedUrls([]);
      return;
    }

    setLoading(true);
    try {
      const urlMap = await getSignedUrls(safeUrls);
      setSignedUrls(safeUrls.map(url => urlMap[url] || url));
    } finally {
      setLoading(false);
    }
  }, [urlsKey]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { signedUrls, loading, refresh };
};
