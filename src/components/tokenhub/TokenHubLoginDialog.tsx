import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { CloudCog, Loader2, LogIn, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  clearTokenHubAuth,
  fetchTokenHubClientResources,
  isTokenHubUnauthorizedError,
  loginTokenHub,
  registerTokenHub,
  resetTokenHubPassword,
  saveTokenHubAuth,
  sendTokenHubEmailCode,
  sendTokenHubPasswordResetCode,
} from "@/lib/tokenhub/client";
import { emitTokenHubAuthChanged } from "@/lib/tokenhub/events";
import {
  syncTokenHubProvidersForApps,
  type TokenHubSyncResult,
} from "@/lib/tokenhub/providers";
import type { TokenHubAuthResponse } from "@/lib/tokenhub/types";

interface TokenHubLoginDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSynced?: () => void | Promise<void>;
  onAuthenticated?: (auth: TokenHubAuthResponse) => void;
  onSyncResult?: (result: TokenHubSyncResult) => void;
  onSyncFailure?: (message: string, unauthorized?: boolean) => void;
  onAuthInvalid?: () => void;
}

type TokenHubAuthMode = "login" | "register" | "reset";

export function TokenHubLoginDialog({
  open,
  onOpenChange,
  onSynced,
  onAuthenticated,
  onSyncResult,
  onSyncFailure,
  onAuthInvalid,
}: TokenHubLoginDialogProps) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<TokenHubAuthMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [emailCode, setEmailCode] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isSendingCode, setIsSendingCode] = useState(false);

  useEffect(() => {
    if (!email.trim() || displayName.trim()) return;
    setDisplayName(email.trim());
  }, [email, displayName]);

  const isBusy = isSubmitting || isSyncing || isSendingCode;
  const canLogin = useMemo(
    () => email.trim().length > 0 && password.length > 0 && !isBusy,
    [email, password, isBusy],
  );
  const canRegister = useMemo(
    () =>
      email.trim().length > 0 &&
      emailCode.trim().length > 0 &&
      password.length >= 8 &&
      displayName.trim().length > 0 &&
      !isBusy,
    [displayName, email, emailCode, password, isBusy],
  );
  const canReset = useMemo(
    () =>
      email.trim().length > 0 &&
      emailCode.trim().length > 0 &&
      password.length >= 8 &&
      !isBusy,
    [email, emailCode, password, isBusy],
  );

  const switchMode = (nextMode: TokenHubAuthMode) => {
    setMode(nextMode);
    setEmailCode("");
    setPassword("");
  };

  const syncResources = async (authToken: string) => {
    setIsSyncing(true);
    try {
      const resources = await fetchTokenHubClientResources(authToken);
      const result = await syncTokenHubProvidersForApps(resources);
      onSyncResult?.(result);
      await onSynced?.();
      toast.success(t("tokenHub.syncSuccess", { ...result }), {
        closeButton: true,
      });
      if (result.skipped > 0) {
        toast.warning(t("tokenHub.syncSkipped", { skipped: result.skipped }));
      }
      onOpenChange(false);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const unauthorized = isTokenHubUnauthorizedError(error);
      onSyncFailure?.(message, unauthorized);
      if (unauthorized) {
        await clearTokenHubAuth();
        onAuthInvalid?.();
        emitTokenHubAuthChanged();
        toast.error(t("tokenHub.sessionExpired"));
      } else {
        toast.error(t("tokenHub.syncError", { message }));
      }
    } finally {
      setIsSyncing(false);
    }
  };

  const handleLogin = async () => {
    if (!canLogin) return;

    setIsSubmitting(true);
    try {
      const auth = await loginTokenHub(email.trim(), password);
      await saveTokenHubAuth({ token: auth.token, user: auth.user });
      onAuthenticated?.(auth);
      emitTokenHubAuthChanged();
      toast.success(t("tokenHub.loginSuccess"));
      await syncResources(auth.token);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      toast.error(t("tokenHub.loginError", { message }));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegister = async () => {
    if (!canRegister) return;

    setIsSubmitting(true);
    try {
      const auth = await registerTokenHub({
        email: email.trim(),
        password,
        display_name: displayName.trim(),
        email_code: emailCode.trim(),
      });
      await saveTokenHubAuth({ token: auth.token, user: auth.user });
      onAuthenticated?.(auth);
      emitTokenHubAuthChanged();
      toast.success(t("tokenHub.registerSuccess"));
      await syncResources(auth.token);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      toast.error(t("tokenHub.registerError", { message }));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetPassword = async () => {
    if (!canReset) return;

    setIsSubmitting(true);
    try {
      await resetTokenHubPassword({
        email: email.trim(),
        password,
        email_code: emailCode.trim(),
      });
      toast.success(t("tokenHub.resetSuccess"));
      switchMode("login");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      toast.error(t("tokenHub.resetError", { message }));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSendCode = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || isSendingCode) return;

    setIsSendingCode(true);
    try {
      if (mode === "reset") {
        await sendTokenHubPasswordResetCode(trimmedEmail);
      } else {
        await sendTokenHubEmailCode(trimmedEmail);
      }
      toast.success(t("tokenHub.codeSent"));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      toast.error(t("tokenHub.codeError", { message }));
    } finally {
      setIsSendingCode(false);
    }
  };

  const submitCurrentMode = () => {
    if (mode === "register") return void handleRegister();
    if (mode === "reset") return void handleResetPassword();
    return void handleLogin();
  };

  const renderAuthFields = () => (
    <>
      <div className="space-y-2">
        <Label htmlFor="tokenhub-email">{t("tokenHub.email")}</Label>
        <Input
          id="tokenhub-email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@example.com"
          autoComplete="email"
        />
      </div>

      {mode !== "login" && (
        <div className="space-y-2">
          <Label htmlFor="tokenhub-email-code">{t("tokenHub.emailCode")}</Label>
          <div className="flex gap-2">
            <Input
              id="tokenhub-email-code"
              value={emailCode}
              onChange={(event) => setEmailCode(event.target.value)}
              placeholder={t("tokenHub.emailCodePlaceholder")}
              className="flex-1"
            />
            <Button
              type="button"
              variant="outline"
              onClick={handleSendCode}
              disabled={!email.trim() || isSendingCode}
              className="shrink-0"
            >
              {isSendingCode ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                t("tokenHub.sendCode")
              )}
            </Button>
          </div>
        </div>
      )}

      {mode === "register" && (
        <div className="space-y-2">
          <Label htmlFor="tokenhub-display-name">
            {t("tokenHub.displayName")}
          </Label>
          <Input
            id="tokenhub-display-name"
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            placeholder={t("tokenHub.displayNamePlaceholder")}
          />
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="tokenhub-password">
          {mode === "reset"
            ? t("tokenHub.newPassword")
            : t("tokenHub.password")}
        </Label>
        <Input
          id="tokenhub-password"
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder={
            mode === "reset"
              ? t("tokenHub.newPasswordPlaceholder")
              : t("tokenHub.password")
          }
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          onKeyDown={(event) => {
            if (event.key === "Enter") submitCurrentMode();
          }}
        />
      </div>

      <div className="flex items-center justify-between text-sm">
        {mode === "login" ? (
          <>
            <button
              type="button"
              className="text-orange-500 hover:text-orange-600"
              onClick={() => switchMode("register")}
            >
              {t("tokenHub.register")}
            </button>
            <button
              type="button"
              className="text-muted-foreground hover:text-foreground"
              onClick={() => switchMode("reset")}
            >
              {t("tokenHub.forgotPassword")}
            </button>
          </>
        ) : (
          <button
            type="button"
            className="text-orange-500 hover:text-orange-600"
            onClick={() => switchMode("login")}
          >
            {t("tokenHub.backToLogin")}
          </button>
        )}
      </div>
    </>
  );

  const submitDisabled =
    mode === "register"
      ? !canRegister
      : mode === "reset"
        ? !canReset
        : !canLogin;
  const submitLabel =
    mode === "register"
      ? t("tokenHub.registerAndSync")
      : mode === "reset"
        ? t("tokenHub.reset")
        : t("tokenHub.loginAndSync");
  const authTitle =
    mode === "register"
      ? t("tokenHub.register")
      : mode === "reset"
        ? t("tokenHub.reset")
        : t("tokenHub.login");
  const authDescription =
    mode === "register"
      ? t("tokenHub.registerDescription")
      : mode === "reset"
        ? t("tokenHub.resetDescription")
        : t("tokenHub.loginDescription");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md overflow-hidden p-0" zIndex="alert">
        <DialogHeader className="border-b border-border-default bg-muted/25 px-6 py-5">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-orange-500/25 bg-orange-500/10 text-orange-500 shadow-sm shadow-orange-950/10">
            <CloudCog className="h-5 w-5" />
          </div>
          <DialogTitle className="text-2xl">{authTitle}</DialogTitle>
          <DialogDescription className="text-base leading-6">
            {authDescription}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 px-6 py-5">{renderAuthFields()}</div>

        <DialogFooter className="border-t border-border-default bg-muted/20 px-6 py-4">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t("common.cancel")}
          </Button>
          <Button onClick={submitCurrentMode} disabled={submitDisabled}>
            {isSubmitting || isSyncing ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : mode === "register" ? (
              <UserPlus className="mr-2 h-4 w-4" />
            ) : (
              <LogIn className="mr-2 h-4 w-4" />
            )}
            {submitLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
