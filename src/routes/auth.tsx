import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { supabase } from "@/integrations/supabase/client";
import { track } from "@/lib/analytics";
import { useAuth } from "@/lib/auth";
import { safeAuthRedirect } from "@/lib/validation";
import { useSettings } from "@/lib/settings";

export const Route = createFileRoute("/auth")({
  validateSearch: (search: Record<string, unknown>): { redirect?: string; mode?: string } => ({
    ...(typeof search["redirect"] === "string" ? { redirect: search["redirect"] } : {}),
    ...(typeof search["mode"] === "string" ? { mode: search["mode"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Connexion ou création de compte | Dany Beats" },
      {
        name: "description",
        content:
          "Connectez-vous pour aimer des beats, commenter les instrumentales et retrouver vos productions favorites.",
      },
      { property: "og:title", content: "Connexion | Dany Beats" },
      {
        property: "og:description",
        content: "Accédez à votre compte Dany Beats pour aimer et commenter les instrumentales.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const { data: settings } = useSettings();
  const brandName =
    settings?.site_name || settings?.company_name || settings?.producer_name || "Dany Beats";
  const { redirect, mode: searchMode } = Route.useSearch();
  const navigate = useNavigate();
  const { user, loading, isAdmin, roleLoading } = useAuth();

  const isPasswordReset = searchMode === "reset";
  const [mode, setMode] = useState<"signin" | "signup" | "recovery" | "reset">(
    isPasswordReset ? "reset" : "signin",
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const [emailSent, setEmailSent] = useState(false);

  const destination = safeAuthRedirect(redirect);

  useEffect(() => {
    if (isPasswordReset || loading || !user || roleLoading) return;
    // Admins go straight to the dashboard; regular users stay on the public site.
    navigate({ to: isAdmin ? "/admin" : destination, replace: true });
  }, [isPasswordReset, loading, user, roleLoading, isAdmin, destination, navigate]);

  useEffect(() => {
    if (isPasswordReset) setMode("reset");
  }, [isPasswordReset]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "recovery") {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/auth?mode=reset`,
        });
        if (error) throw error;
        setEmailSent(true);
        return;
      }

      if (mode === "reset") {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        toast.success("Votre mot de passe a été mis à jour.");
        await navigate({ to: "/", replace: true });
        return;
      }

      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: window.location.origin,
            data: { display_name: displayName || email.split("@")[0] },
          },
        });
        if (error) throw error;
        void track("user_signup");
        if (!data.session) {
          setEmailSent(true);
          return;
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        void track("user_login");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Échec de l'authentification");
    } finally {
      setBusy(false);
    }
  }

  async function handleGoogle() {
    setBusy(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth?redirect=${encodeURIComponent(destination)}`,
        },
      });
      if (error) {
        toast.error("La connexion Google a échoué. Réessayez.");
        return;
      }
      void track("user_login");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "La connexion Google a échoué.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-screen place-items-center px-5 py-16">
      <div className="w-full max-w-sm">
        <Link
          to="/"
          className="font-display block text-center text-xl font-semibold tracking-tighter uppercase"
        >
          {brandName}
        </Link>

        {emailSent ? (
          <div className="mt-10 rounded-3xl bg-surface p-6 text-center ring-1 ring-border">
            <h1 className="font-display text-xl">
              {mode === "recovery" ? "Consultez votre boîte mail" : "Vérifiez votre boîte mail"}
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {mode === "recovery"
                ? `Si un compte correspond à ${email}, un lien de réinitialisation lui a été envoyé.`
                : `Nous avons envoyé un lien de confirmation à ${email}. Confirmez-le pour finaliser la création de votre compte.`}
            </p>
          </div>
        ) : (
          <>
            <h1 className="font-display mt-10 text-center text-3xl font-semibold tracking-tight">
              {mode === "signin"
                ? "Content de vous revoir"
                : mode === "signup"
                  ? "Créer votre compte"
                  : mode === "recovery"
                    ? "Mot de passe oublié"
                    : "Choisir un nouveau mot de passe"}
            </h1>
            <p className="mt-2 text-center text-sm text-muted-foreground">
              {mode === "recovery"
                ? "Saisissez votre adresse e-mail pour recevoir un lien de réinitialisation."
                : mode === "reset"
                  ? "Choisissez un nouveau mot de passe pour votre compte."
                  : "Aimez des beats, commentez et retrouvez vos favoris au même endroit."}
            </p>

            {mode === "signin" || mode === "signup" ? (
              <>
                <Button
                  variant="surface"
                  size="lg"
                  block
                  className="mt-8"
                  disabled={busy}
                  onClick={() => void handleGoogle()}
                >
                  Continuer avec Google
                </Button>

                <div className="my-6 flex items-center gap-3 text-[10px] tracking-widest text-muted-foreground uppercase">
                  <span className="h-px flex-1 bg-border" />
                  ou
                  <span className="h-px flex-1 bg-border" />
                </div>
              </>
            ) : null}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === "signup" ? (
                <Field label="Nom affiché" htmlFor="displayName">
                  <Input
                    id="displayName"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    autoComplete="nickname"
                    placeholder="Comment devons-nous vous appeler ?"
                  />
                </Field>
              ) : null}
              {mode !== "reset" ? (
                <Field label="E-mail" htmlFor="email">
                  <Input
                    id="email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                    placeholder="vous@exemple.com"
                  />
                </Field>
              ) : null}
              {mode !== "recovery" ? (
                <Field
                  label={mode === "reset" ? "Nouveau mot de passe" : "Mot de passe"}
                  htmlFor="password"
                >
                  <Input
                    id="password"
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete={mode === "signin" ? "current-password" : "new-password"}
                    placeholder="••••••••"
                  />
                </Field>
              ) : null}
              {mode === "signin" ? (
                <button
                  type="button"
                  className="text-sm text-primary underline underline-offset-4"
                  onClick={() => {
                    setEmailSent(false);
                    setMode("recovery");
                  }}
                >
                  Mot de passe oublié ?
                </button>
              ) : null}
              <Button type="submit" size="lg" block disabled={busy}>
                {busy
                  ? "Veuillez patienter…"
                  : mode === "signin"
                    ? "Se connecter"
                    : mode === "signup"
                      ? "Créer mon compte"
                      : mode === "recovery"
                        ? "Envoyer le lien"
                        : "Enregistrer le mot de passe"}
              </Button>
            </form>

            {mode === "signin" || mode === "signup" ? (
              <p className="mt-6 text-center text-sm text-muted-foreground">
                {mode === "signin" ? "Première visite ?" : "Vous avez déjà un compte ?"}{" "}
                <button
                  className="text-primary underline underline-offset-4"
                  onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
                >
                  {mode === "signin" ? "Créer un compte" : "Se connecter"}
                </button>
              </p>
            ) : (
              <p className="mt-6 text-center text-sm text-muted-foreground">
                <button
                  className="text-primary underline underline-offset-4"
                  onClick={() => {
                    setEmailSent(false);
                    setMode("signin");
                  }}
                >
                  Retour à la connexion
                </button>
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
