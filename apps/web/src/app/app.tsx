import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createBrowserRouter, Navigate } from "react-router";
import { RouterProvider } from "react-router/dom";
import { KeptViewsProvider } from "@/features/workspace/kept-views";
import { I18nProvider } from "@/i18n/i18n";
import { OrdersPage } from "./orders-page";
import { TasksPage } from "./tasks-page";

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });

const router = createBrowserRouter([
  { path: "/orders", element: <OrdersPage /> },
  { path: "/tasks", element: <TasksPage /> },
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
