import { useEffect, useMemo, useState } from "react";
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

function modeTitle(mode: TokenHubAuthMode): string {
  if (mode === "register") return "创建账户";
  if (mode === "reset") return "重置密码";
  return "登录";
}

function modeDescription(mode: TokenHubAuthMode): string {
  if (mode === "register") return "创建账户后自动同步订阅资源。";
  if (mode === "reset") return "输入邮箱验证码后设置新密码，完成后回到登录。";
  return "自动同步 TokenHub 订阅资源，并导入为 TokenSwitch Provider。";
}

export function TokenHubLoginDialog({
  open,
  onOpenChange,
  onSynced,
  onAuthenticated,
  onSyncResult,
  onSyncFailure,
  onAuthInvalid,
}: TokenHubLoginDialogProps) {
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
      toast.success(
        "TokenHub 同步完成：新增 " +
          result.added +
          "，更新 " +
          result.updated +
          "，移除 " +
          result.removed,
        { closeButton: true },
      );
      if (result.skipped > 0) {
        toast.warning("有 " + result.skipped + " 个资源暂不支持，已跳过");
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
        toast.error("TokenHub 登录已失效，请重新登录");
      } else {
        toast.error("TokenHub 同步失败：" + message);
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
      toast.success("TokenHub 登录成功");
      await syncResources(auth.token);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      toast.error("TokenHub 登录失败：" + message);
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
      toast.success("TokenHub 账户创建成功");
      await syncResources(auth.token);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      toast.error("创建账户失败：" + message);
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
      toast.success("密码已重置，请重新登录");
      switchMode("login");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      toast.error("重置密码失败：" + message);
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
      toast.success("验证码已发送");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      toast.error("验证码发送失败：" + message);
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
        <Label htmlFor="tokenhub-email">邮箱</Label>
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
          <Label htmlFor="tokenhub-email-code">邮箱验证码</Label>
          <div className="flex gap-2">
            <Input
              id="tokenhub-email-code"
              value={emailCode}
              onChange={(event) => setEmailCode(event.target.value)}
              placeholder="6 位验证码"
              className="flex-1"
            />
            <Button
              type="button"
              variant="outline"
              onClick={handleSendCode}
              disabled={!email.trim() || isSendingCode}
              className="shrink-0"
            >
              {isSendingCode ? <Loader2 className="h-4 w-4 animate-spin" /> : "发送验证码"}
            </Button>
          </div>
        </div>
      )}

      {mode === "register" && (
        <div className="space-y-2">
          <Label htmlFor="tokenhub-display-name">显示名称</Label>
          <Input
            id="tokenhub-display-name"
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            placeholder="显示在 TokenHub 的名称"
          />
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="tokenhub-password">
          {mode === "reset" ? "新密码" : "密码"}
        </Label>
        <Input
          id="tokenhub-password"
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder={mode === "reset" ? "至少 8 位新密码" : "TokenHub 密码"}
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
              创建账户
            </button>
            <button
              type="button"
              className="text-muted-foreground hover:text-foreground"
              onClick={() => switchMode("reset")}
            >
              忘记密码？
            </button>
          </>
        ) : (
          <button
            type="button"
            className="text-orange-500 hover:text-orange-600"
            onClick={() => switchMode("login")}
          >
            返回登录
          </button>
        )}
      </div>
    </>
  );

  const submitDisabled =
    mode === "register" ? !canRegister : mode === "reset" ? !canReset : !canLogin;
  const submitLabel =
    mode === "register" ? "创建并同步" : mode === "reset" ? "重置密码" : "登录并同步";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md overflow-hidden p-0" zIndex="alert">
        <DialogHeader className="border-b border-border-default bg-muted/25 px-6 py-5">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-orange-500/25 bg-orange-500/10 text-orange-500 shadow-sm shadow-orange-950/10">
            <CloudCog className="h-5 w-5" />
          </div>
          <DialogTitle className="text-2xl">
            {modeTitle(mode)}
          </DialogTitle>
          <DialogDescription className="text-base leading-6">
            {modeDescription(mode)}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 px-6 py-5">{renderAuthFields()}</div>

        <DialogFooter className="border-t border-border-default bg-muted/20 px-6 py-4">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            取消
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
