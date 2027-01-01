import { lazy } from "react";
import { createBrowserRouter, Navigate } from "react-router";
import { RouterProvider } from "react-router/dom";
import { I18nProvider } from "@/i18n/i18n";
import { ErrorPage } from "./error-page";

// These load once the person is known, so that signing in does not wait for the whole workspace.
const OrdersPage = lazy(async () => ({ default: (await import("./orders-page")).OrdersPage }));
const TasksPage = lazy(async () => ({ default: (await import("./tasks-page")).TasksPage }));
const DataPage = lazy(async () => ({ default: (await import("./data-page")).DataPage }));
const DataHomePage = lazy(async () => ({
  default: (await import("./data-home-page")).DataHomePage,
}));
const SavedViewPage = lazy(async () => ({
  default: (await import("./saved-view-page")).SavedViewPage,
}));
const DataImportPage = lazy(async () => ({
  default: (await import("./data-import-page")).DataImportPage,
}));
const OrderImportPage = lazy(async () => ({
  default: (await import("./order-import-page")).OrderImportPage,
}));
const OrderReportPage = lazy(async () => ({
  default: (await import("./order-report-page")).OrderReportPage,
}));
const MemoryPage = lazy(async () => ({ default: (await import("./memory-page")).MemoryPage }));
const SettingsPage = lazy(async () => ({
  default: (await import("./settings-page")).SettingsPage,
}));

// Each page loads with its own code, so the public page does not wait for the workspace.
// The page for errors is part of the first file, because it must also work when another one does not arrive.
const landing = {
  lazy: async () => ({ Component: (await import("./landing-page")).LandingPage }),
  hydrateFallbackElement: <></>,
  errorElement: <ErrorPage />,
};
const router = createBrowserRouter([
  { path: "/", ...landing },
  // The page had this address for a while. The server sends it on as well: apps/api/src/infrastructure/web-app.ts.
  { path: "/bakery", element: <Navigate to="/" replace /> },
  {
    lazy: async () => ({ Component: (await import("./workspace")).Workspace }),
    hydrateFallbackElement: <></>,
    errorElement: <ErrorPage />,
    children: [
      {
        lazy: async () => ({ Component: (await import("./workspace")).SharedRecords }),
        children: [
          { path: "/orders", element: <OrdersPage /> },
          { path: "/orders/import", element: <OrderImportPage /> },
          { path: "/orders/report", element: <OrderReportPage /> },
          { path: "/tasks", element: <TasksPage /> },
        ],
      },
      // "import" is never the ID of a dataset: those are UUIDs, or begin with "example-".
      { path: "/data/import", element: <DataImportPage /> },
      { path: "/data/views/:viewId", element: <SavedViewPage /> },
      { path: "/data", element: <DataHomePage /> },
      { path: "/data/:datasetId", element: <DataPage /> },
      { path: "/memory", element: <MemoryPage /> },
      {
        path: "/settings",
        element: <SettingsPage />,
      },
      { path: "*", element: <Navigate to="/data" replace /> },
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
