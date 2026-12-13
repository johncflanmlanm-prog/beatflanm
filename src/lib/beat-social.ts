import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";

import { createPublicSupabaseClient, getSupabaseConfig } from "@/integrations/supabase/config";
import type { Database } from "@/integrations/supabase/types";
import { BEAT_COLUMNS, type Beat } from "@/lib/beats";

export type BeatSocialMetadata = {
  title: string;
  description: string;
  image: string;
  url: string;
};

export type BeatSocialData = {
  beat: Beat | null;
  metadata: BeatSocialMetadata | null;
};

type CachedBeatSocialData = {
  expiresAt: number;
  result: BeatSocialData;
};

export function buildBeatSocialMetadata(
  beat: Pick<Database["public"]["Tables"]["beats"]["Row"], "title" | "slug" | "description">,
  origin: string,
  image: string,
): BeatSocialMetadata {
  return {
    title: `${beat.title} | DANY BEATS`,
    description:
      beat.description?.trim() ||
      `Découvre ${beat.title}, une nouvelle production musicale signée DANY BEATS.`,
    image,
    url: new URL(`/beats/${encodeURIComponent(beat.slug)}`, origin).toString(),
  };
}

const METADATA_CACHE_TTL_MS = 5 * 60 * 1000;
const METADATA_CACHE_LIMIT = 128;
const metadataCache = new Map<string, CachedBeatSocialData>();

export const getBeatSocialMetadata = createServerFn({ method: "GET" })
  .validator((slug: unknown) => (typeof slug === "string" ? slug : ""))
  .handler(async ({ data: slug }): Promise<BeatSocialData> => {
    if (!slug || slug.length > 100 || !/^[a-z0-9-]+$/i.test(slug)) {
      return { beat: null, metadata: null };
    }

    const origin = new URL(getRequest().url).origin;
    const cacheKey = `${origin}/${slug}`;
    const cached = metadataCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached.result;
    if (cached) metadataCache.delete(cacheKey);

    let supabaseUrl: string;
    let supabase: ReturnType<typeof createPublicSupabaseClient>;
    try {
      supabaseUrl = getSupabaseConfig().url;
      supabase = createPublicSupabaseClient({
        auth: { persistSession: false, autoRefreshToken: false },
      });
    } catch (error) {
      console.error("[Beat social metadata] Supabase configuration is unavailable.", error);
      return { beat: null, metadata: null };
    }

    let beat: Beat | null;
    try {
      const { data, error } = await supabase
        .from("beats")
        .select(BEAT_COLUMNS)
        .eq("slug", slug)
        .eq("status", "published")
        .maybeSingle();

      if (error) {
        console.error("[Beat social metadata] Unable to load the published beat.", error);
        return { beat: null, metadata: null };
      }
      beat = data as unknown as Beat | null;
    } catch (error) {
      console.error("[Beat social metadata] Supabase is temporarily unavailable.", error);
      return { beat: null, metadata: null };
    }

    if (!beat) return { beat: null, metadata: null };

    const fallbackImage = new URL("/icons/app-icon-512.png", origin).toString();
    const candidateImage = beat.cover_path
      ? supabase.storage.from("covers").getPublicUrl(beat.cover_path).data.publicUrl
      : beat.media_source === "youtube"
        ? beat.youtube_thumbnail_url
        : null;

    let image = fallbackImage;
    if (candidateImage) {
      try {
        const candidateUrl = new URL(candidateImage);
        const supabaseOrigin = new URL(supabaseUrl).origin;
        const allowedImageHost =
          candidateUrl.protocol === "https:" &&
          (candidateUrl.origin === supabaseOrigin || candidateUrl.hostname === "i.ytimg.com");
        if (!allowedImageHost) {
          console.warn(
            "[Beat social metadata] Cover host is not allowed; using the default image.",
          );
        } else {
          const response = await fetch(candidateImage, {
            method: "HEAD",
            redirect: "manual",
            signal: AbortSignal.timeout(2500),
          });
          if (response.ok) image = candidateImage;
          else {
            console.warn(
              `[Beat social metadata] Cover returned HTTP ${response.status}; using the default image.`,
            );
          }
        }
      } catch (error) {
        console.warn(
          "[Beat social metadata] Cover could not be verified; using the default image.",
          error,
        );
      }
    }

    const result = {
      beat,
      metadata: buildBeatSocialMetadata(beat, origin, image),
    };

    if (metadataCache.size >= METADATA_CACHE_LIMIT) {
      const oldestSlug = metadataCache.keys().next().value;
      if (oldestSlug) metadataCache.delete(oldestSlug);
    }
    metadataCache.set(cacheKey, { result, expiresAt: Date.now() + METADATA_CACHE_TTL_MS });

    return result;
  });
