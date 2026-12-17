import { createFileRoute, redirect } from "@tanstack/react-router";

/**
 * The old category screen is retired. Its links and bookmarks open the Categories page with the
 * same category selected; a subcategory slug is resolved there to its main category and scope.
 */
export const Route = createFileRoute("/c/$slug")({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: "/categories",
      search: { category: params.slug },
      statusCode: 301,
      replace: true,
    });
  },
});
