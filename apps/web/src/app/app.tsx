import { createBrowserRouter, Navigate } from "react-router";
import { RouterProvider } from "react-router/dom";
import { I18nProvider } from "@/i18n/i18n";

// Each page loads with its own code, so the public page does not wait for the workspace.
const router = createBrowserRouter([
  {
    path: "/",
    lazy: async () => ({ Component: (await import("./landing-page")).LandingPage }),
    hydrateFallbackElement: <></>,
  },
  {
    lazy: async () => ({ Component: (await import("./workspace")).Workspace }),
    hydrateFallbackElement: <></>,
    children: [
      {
        path: "/orders",
        lazy: async () => ({ Component: (await import("./orders-page")).OrdersPage }),
      },
      {
        path: "/tasks",
        lazy: async () => ({ Component: (await import("./tasks-page")).TasksPage }),
      },
      {
        path: "/settings",
        lazy: async () => ({ Component: (await import("./settings-page")).SettingsPage }),
      },
      { path: "*", element: <Navigate to="/orders" replace /> },
    ],
  },
]);

export function App() {
  return (
    <I18nProvider>
      <RouterProvider router={router} />
    </I18nProvider>
  );
}
