import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import {
  ThemeProvider,
  themeBootstrapScript,
  normalizeThemePreference,
  useTheme,
  type ThemePreference,
} from "@/lib/theme";

function mediaController(initialDark: boolean) {
  let listener: (() => void) | undefined;
  const media = {
    matches: initialDark,
    media: "(prefers-color-scheme: dark)",
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: (_event: string, next: () => void) => {
      listener = next;
    },
    removeEventListener: () => {
      listener = undefined;
    },
    dispatchEvent: () => true,
  };
  window.matchMedia = () => media as unknown as MediaQueryList;
  return {
    setDark(dark: boolean) {
      media.matches = dark;
      act(() => listener?.());
    },
  };
}

function ThemeControl() {
  const { preference, setPreference } = useTheme();
  return (
    <>
      <output aria-label="preference">{preference}</output>
      {(["light", "dark", "system"] as ThemePreference[]).map((value) => (
        <button key={value} onClick={() => setPreference(value)}>
          {value}
        </button>
      ))}
    </>
  );
}

describe("appearance preference", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.classList.remove("light", "dark");
  });

  it.each([
    [null, "light"],
    ["dark", "dark"],
    ["system", "dark"],
    ["light", "light"],
  ] as const)(
    "matches the initial paint and provider on a dark device with %s",
    async (saved, expected) => {
      mediaController(true);
      if (saved) localStorage.setItem("bm.theme", saved);
      new Function(themeBootstrapScript)();
      expect(document.documentElement).toHaveClass(expected);
      render(
        <ThemeProvider>
          <ThemeControl />
        </ThemeProvider>,
      );
      await waitFor(() =>
        expect(screen.getByLabelText("preference")).toHaveTextContent(saved ?? "light"),
      );
      expect(document.documentElement).toHaveClass(expected);
    },
  );
  it("follows device appearance changes when System is saved", async () => {
    localStorage.setItem("bm.theme", "system");
    const device = mediaController(false);
    render(<ThemeProvider>{null}</ThemeProvider>);
    await waitFor(() => expect(document.documentElement).toHaveClass("light"));
    device.setDark(true);
    expect(document.documentElement).toHaveClass("dark");
    expect(document.documentElement).not.toHaveClass("light");
    device.setDark(false);
    expect(document.documentElement).toHaveClass("light");
  });

  it("Light and Dark override the device and persist across reopening", async () => {
    mediaController(true);
    localStorage.setItem("bm.theme", "light");
    const first = render(
      <ThemeProvider>
        <ThemeControl />
      </ThemeProvider>,
    );
    await waitFor(() => expect(document.documentElement).toHaveClass("light"));
    expect(document.documentElement).not.toHaveClass("dark");

    fireEvent.click(screen.getByRole("button", { name: "dark" }));
    await waitFor(() => expect(document.documentElement).toHaveClass("dark"));
    expect(localStorage.getItem("bm.theme")).toBe("dark");
    first.unmount();

    render(
      <ThemeProvider>
        <ThemeControl />
      </ThemeProvider>,
    );
    await waitFor(() => expect(screen.getByLabelText("preference")).toHaveTextContent("dark"));
    expect(document.documentElement).toHaveClass("dark");
  });

  it("treats missing or invalid saved values as Light", () => {
    expect(normalizeThemePreference(null)).toBe("light");
    expect(normalizeThemePreference("invalid")).toBe("light");
    expect(normalizeThemePreference("light")).toBe("light");
    expect(normalizeThemePreference("dark")).toBe("dark");
  });
});
