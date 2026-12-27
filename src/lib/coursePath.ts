const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (value: string) => UUID.test(value);

/** The course page URL, using the readable slug when we have it. Old id URLs still work and redirect. */
export const coursePath = (course: { id: string; slug?: string | null }) => `/course/${course.slug || course.id}`;

/** "Cambridge Economics: Mock Interviews!" -> "cambridge-economics-mock-interviews" */
export const slugify = (title: string) =>
  title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 60)
    .replace(/-$/, "") || "course";
