import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createBrowserRouter, Navigate } from "react-router";
import { RouterProvider } from "react-router/dom";
import { KeptViewsProvider } from "@/features/workspace/kept-views";
import { I18nProvider } from "@/i18n/i18n";

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });

// Each page loads with its own code, so the public page does not wait for the workspace.
const router = createBrowserRouter([
  {
    path: "/",
    lazy: async () => ({ Component: (await import("./landing-page")).LandingPage }),
    hydrateFallbackElement: <></>,
  },
  {
    path: "/orders",
    lazy: async () => ({ Component: (await import("./orders-page")).OrdersPage }),
    hydrateFallbackElement: <></>,
  },
  {
    path: "/tasks",
    lazy: async () => ({ Component: (await import("./tasks-page")).TasksPage }),
    hydrateFallbackElement: <></>,
  },
  { path: "*", element: <Navigate to="/orders" replace /> },
]);

export function App() {
  return (
    <I18nProvider>
      <QueryClientProvider client={queryClient}>
        <KeptViewsProvider>
          <RouterProvider router={router} />
        </KeptViewsProvider>
      </QueryClientProvider>
    </I18nProvider>
  );
}
