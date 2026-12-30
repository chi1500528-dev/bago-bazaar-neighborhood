import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useState, useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { brandingAssets } from "@/lib/branding-assets";
import { AppProvider } from "../lib/app-state";
import { PageShell } from "../components/site/shell";
import { useStartupHome } from "@/hooks/use-startup-home";
import { Toaster } from "../components/ui/sonner";
import { Notifier } from "../lib/notify";
import { ThemeProvider, themeBootstrapScript } from "../lib/theme";

function Failure({ retry }: { retry?: () => void }) {
  const [en, setEn] = useState(false);
  useEffect(() => {
    try {
      setEn(JSON.parse(localStorage.getItem("bm.lang") ?? "null") === "en");
    } catch {
      /* default language */
    }
  }, []);
  return (
    <main className="grid min-h-[60vh] place-items-center px-4 text-center">
      <div className="surface max-w-md space-y-4 p-5 wrap-anywhere">
        <h1 className="text-xl font-bold">
          {retry
            ? en
              ? "We couldn’t load this page."
              : "ဤစာမျက်နှာကို ဖွင့်၍မရပါ။"
            : en
              ? "Page not found"
              : "စာမျက်နှာ ရှာမတွေ့ပါ။"}
        </h1>
        <div className="flex flex-wrap justify-center gap-2">
          {retry && (
            <button
              onClick={retry}
              className="min-h-11 rounded-xl bg-primary px-4 text-primary-foreground"
            >
              {en ? "Try again" : "ထပ်ကြိုးစားရန်"}
            </button>
          )}
          <Link
            to="/"
            className="inline-flex min-h-11 items-center rounded-xl border bg-card px-4 text-primary"
          >
            {en ? "Go home" : "ပင်မသို့ ပြန်သွားရန်"}
          </Link>
        </div>
      </div>
    </main>
  );
}
function NotFoundComponent() {
  return <Failure />;
}
function ErrorComponent({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <Failure
      retry={() => {
        void router.invalidate();
        reset();
      }}
    />
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "theme-color", content: "#104B32" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-title", content: "ပဲခူးဈေး" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
      { title: "Bago Market · ပဲခူးဈေး" },
      {
        name: "description",
        content: "Bago Region's marketplace for local shops, food and groceries.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    scripts: [
      { children: themeBootstrapScript },
      // The Android app keeps the app-style layout at every width (see the `desk` variant).
      {
        children:
          "(function(){try{var c=window.Capacitor;if(c&&c.isNativePlatform&&c.isNativePlatform())document.documentElement.setAttribute('data-native-app','')}catch(e){}})();",
      },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "icon", href: brandingAssets.favicon.ico, sizes: "any" },
      { rel: "icon", href: brandingAssets.favicon.tiny, type: "image/png", sizes: "16x16" },
      { rel: "icon", href: brandingAssets.favicon.small, type: "image/png", sizes: "32x32" },
      { rel: "icon", href: brandingAssets.favicon.large, type: "image/png", sizes: "48x48" },
      { rel: "manifest", href: brandingAssets.favicon.manifest },
      { rel: "apple-touch-icon", href: brandingAssets.favicon.appleTouch, sizes: "180x180" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="my" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const staff = useRouterState({ select: (s) => s.location.pathname.startsWith("/staff/") });
  const startupHome = useStartupHome();

  return (
    <QueryClientProvider client={queryClient}>
      {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
      <AppProvider>
        <ThemeProvider>
          {staff ? (
            <Outlet />
          ) : (
            <>
              <PageShell startupHome={startupHome}>
                <Outlet />
              </PageShell>
              <Notifier />
            </>
          )}
          <Toaster position="top-center" />
        </ThemeProvider>
      </AppProvider>
    </QueryClientProvider>
  );
}
