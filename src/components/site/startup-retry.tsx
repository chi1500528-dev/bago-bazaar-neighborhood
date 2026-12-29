import { useApp } from "@/lib/app-state";

export function StartupRetry({ onRetry }: { onRetry?: (() => void) | undefined }) {
  const { t } = useApp();
  return (
    <div role="alert" className="surface mx-auto my-6 max-w-md space-y-3 p-4 text-center">
      <p>{t("startup.failed")}</p>
      <button
        type="button"
        onClick={onRetry ?? (() => window.location.reload())}
        className="min-h-11 rounded-full bg-primary-soft px-4 font-semibold text-primary"
      >
        {t("common.retry")}
      </button>
    </div>
  );
}
