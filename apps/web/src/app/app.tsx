import { QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { createBrowserRouter, Navigate, Outlet } from "react-router";
import { RouterProvider } from "react-router/dom";
import { I18nProvider } from "@/i18n/i18n";
import { createQueryClient } from "@/lib/queries";
import { OrdersPage } from "./orders-page";
import { SessionGate } from "./session-gate";
import { SettingsPage } from "./settings-page";
import { TasksPage } from "./tasks-page";

const router = createBrowserRouter([
  {
    element: (
      <SessionGate>
        <Outlet />
      </SessionGate>
    ),
    children: [
      { path: "/orders", element: <OrdersPage /> },
      { path: "/tasks", element: <TasksPage /> },
      { path: "/settings", element: <SettingsPage /> },
      { path: "*", element: <Navigate to="/orders" replace /> },
    ],
  },
]);

export function App() {
  const [queryClient] = useState(createQueryClient);
  return (
    <I18nProvider>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </I18nProvider>
  );
}
