import { createBrowserRouter } from "react-router-dom";
import AuthCallback from "./AuthCallback";
import { RocketListPage } from "./components/rocket-list-page";
import { RocketBuilderPage } from "./components/rocket-builder-page";

export const router: ReturnType<typeof createBrowserRouter> = createBrowserRouter(
  [
    {
      path: "/",
      element: <RocketListPage />,
    },
    {
      path: "/rocket/:rocketId",
      element: <RocketBuilderPage />,
    },
    {
      // This is the route defined in your application's redirect URL
      path: "/auth/callback",
      element: <AuthCallback />,
    },
  ],
  { basename: import.meta.env.BASE_URL },
);
