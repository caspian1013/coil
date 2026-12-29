import { createFileRoute } from "@tanstack/react-router";

import { SpringPage } from "../features/fatiao/components/FatiaoPage";
import { springSearchFromUrl } from "../features/fatiao/springSearch";

function SpringRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <SpringPage
      view={search.view}
      onViewChange={(view) => {
        void navigate({ search: { view }, replace: true });
      }}
    />
  );
}

export const Route = createFileRoute("/_chat/spring")({
  validateSearch: springSearchFromUrl,
  component: SpringRoute,
});
