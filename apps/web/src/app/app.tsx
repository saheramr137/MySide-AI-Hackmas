import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createBrowserRouter, Navigate } from "react-router";
import { RouterProvider } from "react-router/dom";
import { KeptViewsProvider } from "@/features/workspace/kept-views";
import { OrdersPage } from "./orders-page";
import { TasksPage } from "./tasks-page";

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } });

const router = createBrowserRouter([
  { path: "/tasks", element: <TasksPage /> },
  { path: "/orders", element: <OrdersPage /> },
  { path: "*", element: <Navigate to="/tasks" replace /> },
]);

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <KeptViewsProvider>
        <RouterProvider router={router} />
      </KeptViewsProvider>
    </QueryClientProvider>
  );
}
