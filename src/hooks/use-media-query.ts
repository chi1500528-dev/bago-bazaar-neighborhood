import { useEffect, useState } from "react";

/** False on the server and first paint, so the narrow-screen behaviour is the default. */
export function useMediaQuery(query: string) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const media = window.matchMedia(query);
    const sync = () => setOn(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, [query]);
  return on;
}

/** True only in laptop and desktop browsers; the Android app keeps the app-style layout at any width. */
export function useDeskLayout() {
  const wide = useMediaQuery("(min-width: 1024px)");
  const [native, setNative] = useState(true);
  useEffect(() => setNative(document.documentElement.hasAttribute("data-native-app")), []);
  return wide && !native;
}
