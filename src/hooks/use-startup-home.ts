import { useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { feedSearch } from "@/lib/domain/mobile-home";

// Keep this at the router root, which survives even when Staff replaces PageShell.
// Clearing a feed filter, following the logo or popping history is never a launch.
export function useStartupHome() {
  const bareHome = useRouterState({
    select: ({ location }) =>
      location.pathname === "/" &&
      !("view" in location.search) &&
      Object.keys(feedSearch(location.search)).length === 0,
  });
  const [launch, setLaunch] = useState(bareHome);
  useEffect(() => {
    if (!bareHome) setLaunch(false);
  }, [bareHome]);
  return launch && bareHome;
}
