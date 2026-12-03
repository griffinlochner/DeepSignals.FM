import { useEffect, useState, type ComponentType } from "react";

function normalizePathname(pathname: string) {
  const withoutIndexHtml = pathname.endsWith("/index.html")
    ? pathname.slice(0, -"/index.html".length)
    : pathname;

  if (withoutIndexHtml.length > 1 && withoutIndexHtml.endsWith("/")) {
    return withoutIndexHtml.slice(0, -1);
  }

  return withoutIndexHtml || "/";
}

function loadRoute() {
  const pathname = normalizePathname(window.location.pathname);

  if (import.meta.env.DEV && pathname === "/experiments/reactivity-lab") {
    return import("./experiments/reactivity-lab/ReactivityLabPage");
  }

  if (import.meta.env.DEV && pathname === "/experiments/signal-lab") {
    return import("./experiments/signal-lab/SignalLabPage");
  }

  if (pathname === "/player") {
    return import("./pages/PlayerPage");
  }

  if (pathname === "/about") {
    return import("./pages/AboutPage");
  }

  if (pathname === "/submissions") {
    return import("./pages/SubmissionsPage");
  }

  if (pathname === "/updates") {
    return import("./pages/UpdatesPage");
  }

  return import("./pages/LandingPage");
}

type RouteResult =
  | { Page: ComponentType; failed: false }
  | { Page: null; failed: true };

function App() {
  const [route, setRoute] = useState<RouteResult | null>(null);

  useEffect(() => {
    let active = true;
    void loadRoute().then(
      ({ default: Page }) => {
        if (active) setRoute({ Page, failed: false });
      },
      (error: unknown) => {
        console.error("Unable to load this page", error);
        if (active) setRoute({ Page: null, failed: true });
      },
    );
    return () => {
      active = false;
    };
  }, []);

  if (!route) {
    return <div className="route-loading" role="status">Acquiring signal...</div>;
  }

  if (route.failed) {
    return (
      <main className="route-loading" role="alert">
        <p>Unable to load this page. A new version may be available.</p>
        <button type="button" onClick={() => window.location.reload()}>
          Reload page
        </button>
      </main>
    );
  }

  const { Page } = route;
  return <Page />;
}

export default App;
