import { lazy } from "react";
import { createBrowserRouter, Navigate } from "react-router";
import { RouterProvider } from "react-router/dom";
import { I18nProvider } from "@/i18n/i18n";

// These load once the person is known, so that signing in does not wait for the whole workspace.
const OrdersPage = lazy(async () => ({ default: (await import("./orders-page")).OrdersPage }));
const TasksPage = lazy(async () => ({ default: (await import("./tasks-page")).TasksPage }));
const DataPage = lazy(async () => ({ default: (await import("./data-page")).DataPage }));
const DataImportPage = lazy(async () => ({
  default: (await import("./data-import-page")).DataImportPage,
}));
const OrderImportPage = lazy(async () => ({
  default: (await import("./order-import-page")).OrderImportPage,
}));
const OrderReportPage = lazy(async () => ({
  default: (await import("./order-report-page")).OrderReportPage,
}));
const SettingsPage = lazy(async () => ({
  default: (await import("./settings-page")).SettingsPage,
}));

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
        element: <OrdersPage />,
      },
      { path: "/orders/import", element: <OrderImportPage /> },
      { path: "/orders/report", element: <OrderReportPage /> },
      {
        path: "/tasks",
        element: <TasksPage />,
      },
      // "import" is never the ID of a dataset: those are UUIDs, or begin with "example-".
      { path: "/data/import", element: <DataImportPage /> },
      { path: "/data/:datasetId?", element: <DataPage /> },
      {
        path: "/settings",
        element: <SettingsPage />,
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
