import { createClient } from "https://esm.sh/@supabase/supabase-js@2.112.3";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function getVideoId(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password || url.port) return null;

  const hostname = url.hostname.toLowerCase().replace(/^www\./, "");
  let videoId: string | null = null;
  if (hostname === "youtu.be") {
    videoId = url.pathname.split("/").filter(Boolean)[0] ?? null;
  } else if (hostname === "youtube.com" || hostname === "m.youtube.com") {
    if (url.pathname === "/watch") {
      videoId = url.searchParams.get("v");
    } else {
      const [format, id] = url.pathname.split("/").filter(Boolean);
      if (["embed", "shorts", "live"].includes(format ?? "")) videoId = id ?? null;
    }
  }

  return videoId && VIDEO_ID_PATTERN.test(videoId) ? videoId : null;
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return jsonResponse({ error: "Méthode non autorisée." }, 405);
  }

  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) {
    return jsonResponse({ error: "Connectez-vous avec un compte administrateur." }, 401);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ error: "Requête invalide." }, 400);
  }
  const youtubeUrl =
    body && typeof body === "object" && "youtubeUrl" in body && typeof body.youtubeUrl === "string"
      ? body.youtubeUrl.trim()
      : "";
  if (!youtubeUrl || youtubeUrl.length > 2048) {
    return jsonResponse({ error: "Saisissez un lien YouTube valide." }, 400);
  }
  const videoId = getVideoId(youtubeUrl);
  if (!videoId) {
    return jsonResponse(
      { error: "Lien YouTube non valide. Utilisez une URL watch, youtu.be, Shorts ou embed." },
      400,
    );
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseKey =
    Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (!supabaseUrl || !supabaseKey) {
    console.error("Supabase authentication environment is missing for YouTube import.");
    return jsonResponse({ error: "L'importation YouTube n'est pas configurée sur le serveur." }, 500);
  }

  const userClient = createClient(supabaseUrl, supabaseKey, {
    global: { headers: { Authorization: authorization } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) {
    return jsonResponse({ error: "Votre session a expiré. Reconnectez-vous." }, 401);
  }

  const { data: callerIsAdmin, error: roleError } = await userClient.rpc("has_role", {
    _user_id: userData.user.id,
    _role: "admin",
  });
  if (roleError || !callerIsAdmin) {
    return jsonResponse({ error: "L'accès administrateur est requis." }, 403);
  }

  const apiKey = Deno.env.get("YOUTUBE_API_KEY");
  if (!apiKey) {
    console.error("YOUTUBE_API_KEY is not configured for YouTube import.");
    return jsonResponse({ error: "L'importation YouTube n'est pas configurée sur le serveur." }, 500);
  }

  const endpoint = new URL("https://www.googleapis.com/youtube/v3/videos");
  endpoint.search = new URLSearchParams({
    part: "snippet",
    id: videoId,
    key: apiKey,
  }).toString();

  let response: Response;
  try {
    response = await fetch(endpoint);
  } catch (error) {
    console.error("YouTube Data API request failed.", error);
    return jsonResponse({ error: "YouTube est temporairement inaccessible. Réessayez plus tard." }, 502);
  }

  if (!response.ok) {
    console.error(`YouTube Data API returned HTTP ${response.status}.`);
    return jsonResponse(
      {
        error:
          response.status === 403
            ? "L'API YouTube est temporairement indisponible. Vérifiez le quota et la configuration."
            : "Impossible de récupérer les informations YouTube. Réessayez plus tard.",
      },
      502,
    );
  }

  let result: {
    items?: {
      snippet?: {
        title?: string;
        description?: string;
        channelTitle?: string;
        publishedAt?: string;
        thumbnails?: Record<string, { url?: string }>;
      };
    }[];
  };
  try {
    result = await response.json();
  } catch {
    console.error("YouTube Data API returned invalid JSON.");
    return jsonResponse({ error: "Réponse YouTube invalide. Réessayez plus tard." }, 502);
  }

  const snippet = result.items?.[0]?.snippet;
  if (!snippet) {
    return jsonResponse(
      { error: "Vidéo introuvable, privée, supprimée ou inaccessible avec l'API YouTube." },
      404,
    );
  }
  const thumbnailUrl = ["maxres", "standard", "high", "medium", "default"]
    .map((quality) => snippet.thumbnails?.[quality]?.url)
    .find((url): url is string => typeof url === "string");
  if (!snippet.title || !snippet.channelTitle || !thumbnailUrl) {
    return jsonResponse({ error: "Les informations de cette vidéo sont incomplètes." }, 502);
  }

  return jsonResponse({
    videoId,
    title: snippet.title,
    description: snippet.description ?? "",
    thumbnailUrl,
    channelTitle: snippet.channelTitle,
    publishedAt: snippet.publishedAt ?? null,
  });
});
