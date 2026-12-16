import { CATEGORY_OPTIONS, RECURRING_OPTIONS } from "@/lib/admin/billing";

export type FieldType =
  | "text"
  | "textarea"
  | "markdown"
  | "slug"
  | "number"
  | "boolean"
  | "select"
  | "tags"
  | "json"
  | "url"
  | "image"
  | "datetime"
  /** Several images, stored as a JSON array of URLs. */
  | "gallery"
  /** Free text with suggestions loaded from a table (optionsFrom). */
  | "category";

export interface FieldConfig {
  name: string;
  label: string;
  type: FieldType;
  required?: boolean;
  options?: { value: string; label: string }[];
  help?: string;
  min?: number;
  max?: number;
  /** Shown as a column in the list view. */
  inList?: boolean;
  /** Storage folder for "image" fields. */
  folder?: "team" | "blog" | "projects" | "services" | "media";
  /** Markdown fields: show the AI writing help (fix grammar, improve, extend, SEO fields). */
  ai?: boolean;
  aspect?: "landscape" | "square";
  /** Load options at render time from this table (label/slug rows). */
  optionsFrom?: "work_categories";
}

export interface ResourceConfig {
  key: string;
  table: string;
  label: string;
  labelSingular: string;
  /** Column used as the row heading in lists and audit metadata. */
  titleField: string;
  fields: FieldConfig[];
  orderBy: { column: string; ascending: boolean };
  searchColumns: string[];
}

const STATUS_OPTIONS = [
  { value: "draft", label: "Draft" },
  { value: "published", label: "Published" },
];

const SEO_FIELDS: FieldConfig[] = [
  { name: "seo_title", label: "SEO title", type: "text" },
  { name: "seo_description", label: "SEO description", type: "textarea" },
];

/** Which public site shows the row (migration 0031). */
const SITE_FIELD: FieldConfig = {
  name: "site",
  label: "Site",
  type: "select",
  required: true,
  inList: true,
  options: [
    { value: "studio", label: "lynvo.studio" },
    { value: "tech", label: "lynvo.tech" },
    { value: "both", label: "Both sites" },
  ],
  help: "lynvo.studio: going online, branding, growth. lynvo.tech: custom software and security.",
};

export const PROJECT_KIND_OPTIONS = [
  { value: "website", label: "Website (live preview + link)" },
  { value: "landing_page", label: "Landing page" },
  { value: "brand_identity", label: "Brand identity (gallery)" },
  { value: "graphic_design", label: "Graphic design / stationery (gallery)" },
  { value: "app", label: "App / software" },
  { value: "product", label: "Product (video demo + link)" },
];

const RECURRING_OPTIONS_CONFIG = RECURRING_OPTIONS.map(({ value, label }) => ({ value, label }));

export const RESOURCES: ResourceConfig[] = [
  {
    key: "projects",
    table: "projects",
    label: "Projects",
    labelSingular: "Project",
    titleField: "title",
    orderBy: { column: "created_at", ascending: false },
    searchColumns: ["title", "slug", "category"],
    fields: [
      { name: "title", label: "Title", type: "text", required: true, inList: true },
      { name: "slug", label: "Slug", type: "slug", required: true, inList: true, help: "Lowercase, hyphenated. Used in the public URL." },
      { name: "status", label: "Status", type: "select", required: true, options: STATUS_OPTIONS, inList: true },
      { name: "kind", label: "Show as", type: "select", required: true, options: PROJECT_KIND_OPTIONS, inList: true, help: "Websites show a browser-frame preview and a Visit link; identities and designs show a gallery; products show the video demo." },
      { name: "category", label: "Category", type: "category", optionsFrom: "work_categories", inList: true, help: "Pick one, or type a new one. Manage the list under Work categories." },
      { name: "client_name", label: "Client", type: "text" },
      { name: "industry", label: "Industry", type: "text" },
      { name: "excerpt", label: "Short description", type: "textarea", help: "One or two sentences shown on the card." },
      { name: "image_url", label: "Cover / website screenshot", type: "image", folder: "projects" },
      { name: "live_url", label: "Live link", type: "url", help: "The website, product or Behance link." },
      { name: "video_url", label: "Video demo", type: "url", help: "YouTube, Vimeo or an .mp4 link." },
      { name: "gallery", label: "Gallery", type: "gallery", help: "Logo, colours, stationery, mock-ups, screens." },
      { name: "content", label: "Content (JSON)", type: "json", help: "Structured case-study blocks." },
      { name: "tags", label: "Tags", type: "tags", help: "Comma separated." },
      { name: "featured", label: "Featured", type: "boolean", inList: true },
      SITE_FIELD,
      ...SEO_FIELDS,
    ],
  },
  {
    key: "work-categories",
    table: "work_categories",
    label: "Work categories",
    labelSingular: "Work category",
    titleField: "label",
    orderBy: { column: "order", ascending: true },
    searchColumns: ["label", "slug"],
    fields: [
      { name: "label", label: "Name", type: "text", required: true, inList: true },
      { name: "slug", label: "Slug", type: "slug", required: true, inList: true, help: "Used in the portfolio filter URL." },
      { name: "description", label: "Description", type: "textarea" },
      { name: "order", label: "Order", type: "number", min: 0, inList: true },
      { name: "active", label: "Show as a filter", type: "boolean", inList: true },
    ],
  },
  {
    key: "products",
    table: "products",
    label: "Our products",
    labelSingular: "Product",
    titleField: "name",
    orderBy: { column: "order", ascending: true },
    searchColumns: ["name", "slug", "category"],
    fields: [
      { name: "name", label: "Name", type: "text", required: true, inList: true },
      { name: "slug", label: "Slug", type: "slug", required: true, inList: true },
      { name: "status", label: "Status", type: "select", required: true, options: STATUS_OPTIONS, inList: true },
      { name: "tagline", label: "Tagline", type: "text" },
      { name: "description", label: "Description", type: "markdown" },
      { name: "category", label: "Category", type: "category", optionsFrom: "work_categories", inList: true },
      { name: "built_for", label: "Built for", type: "text", help: "e.g. Clinics and salons" },
      { name: "product_url", label: "Product link", type: "url" },
      { name: "video_url", label: "Video demo", type: "url", help: "YouTube, Vimeo or an .mp4 link." },
      { name: "image_url", label: "Cover image", type: "image", folder: "projects" },
      { name: "gallery", label: "Screenshots", type: "gallery" },
      { name: "featured", label: "Featured", type: "boolean", inList: true },
      { name: "order", label: "Order", type: "number", min: 0, inList: true },
    ],
  },
  {
    key: "services",
    table: "services",
    label: "Services",
    labelSingular: "Service",
    titleField: "title",
    orderBy: { column: "order", ascending: true },
    searchColumns: ["title", "slug"],
    fields: [
      { name: "title", label: "Title", type: "text", required: true, inList: true },
      { name: "slug", label: "Slug", type: "slug", required: true, inList: true },
      { name: "excerpt", label: "Excerpt", type: "textarea" },
      { name: "content", label: "Content (JSON)", type: "json", help: "Process, deliverables, FAQ." },
      { name: "tags", label: "Tags", type: "tags" },
      { name: "active", label: "Active", type: "boolean", inList: true },
      { name: "featured", label: "Featured", type: "boolean", inList: true },
      { name: "order", label: "Order", type: "number", min: 0, inList: true },
      { name: "image_url", label: "Image", type: "image", folder: "services" },
      SITE_FIELD,
      ...SEO_FIELDS,
    ],
  },
  {
    key: "blog",
    table: "blog_posts",
    label: "Blog posts",
    labelSingular: "Blog post",
    titleField: "title",
    orderBy: { column: "created_at", ascending: false },
    searchColumns: ["title", "slug"],
    fields: [
      { name: "title", label: "Title", type: "text", required: true, inList: true },
      { name: "slug", label: "Slug", type: "slug", required: true, inList: true },
      { name: "status", label: "Status", type: "select", required: true, options: STATUS_OPTIONS, inList: true },
      { name: "excerpt", label: "Excerpt", type: "textarea" },
      { name: "content", label: "Content", type: "markdown", ai: true, help: "Write in your own words, then use ✨ AI writing help to fix grammar, improve the wording or extend it." },
      { name: "tags", label: "Tags", type: "tags" },
      { name: "cover_image_url", label: "Cover image", type: "image", folder: "blog", help: "Shown at the top of the post and on the blog list. 1600×900 works best." },
      { name: "published_at", label: "Publish date", type: "datetime", inList: true, help: "Set automatically when you publish without a date." },
      SITE_FIELD,
      ...SEO_FIELDS,
    ],
  },
  {
    key: "team",
    table: "team_members",
    label: "Team",
    labelSingular: "Team member",
    titleField: "display_name",
    orderBy: { column: "order", ascending: true },
    searchColumns: ["display_name", "role"],
    fields: [
      { name: "display_name", label: "Name", type: "text", required: true, inList: true },
      { name: "role", label: "Role", type: "text", inList: true },
      { name: "bio", label: "Bio", type: "textarea" },
      { name: "skills", label: "Skills", type: "tags" },
      { name: "social_links", label: "Social links (JSON)", type: "json", help: '{"linkedin":"https://..."}' },
      { name: "image_url", label: "Photo", type: "image", folder: "team", aspect: "square", help: "A square headshot, at least 600×600." },
      { name: "is_active", label: "Active", type: "boolean", inList: true },
      { name: "order", label: "Order", type: "number", min: 0, inList: true },
    ],
  },
  {
    key: "reviews",
    table: "reviews",
    label: "Reviews",
    labelSingular: "Review",
    titleField: "author_name",
    orderBy: { column: "created_at", ascending: false },
    searchColumns: ["author_name", "author_role"],
    fields: [
      { name: "author_name", label: "Author", type: "text", required: true, inList: true },
      { name: "author_role", label: "Author role", type: "text", inList: true },
      { name: "content", label: "Testimonial", type: "textarea", required: true },
      { name: "rating", label: "Rating (1-5)", type: "number", min: 1, max: 5, inList: true },
      { name: "project_label", label: "Project", type: "text", help: "What we did for them, e.g. Website and logo." },
      {
        name: "status",
        label: "Status",
        type: "select",
        required: true,
        inList: true,
        options: [
          { value: "pending", label: "Pending" },
          { value: "approved", label: "Approved" },
          { value: "rejected", label: "Rejected" },
        ],
      },
      { name: "featured", label: "Featured", type: "boolean", inList: true },
    ],
  },
  {
    key: "stats",
    table: "stats",
    label: "Statistics",
    labelSingular: "Statistic",
    titleField: "label",
    orderBy: { column: "order", ascending: true },
    searchColumns: ["label"],
    fields: [
      { name: "label", label: "Label", type: "text", required: true, inList: true },
      { name: "value", label: "Value", type: "text", required: true, inList: true },
      { name: "suffix", label: "Suffix", type: "text", inList: true },
      { name: "active", label: "Active", type: "boolean", inList: true },
      { name: "order", label: "Order", type: "number", min: 0, inList: true },
    ],
  },
  {
    key: "social",
    table: "social_links",
    label: "Social links",
    labelSingular: "Social link",
    titleField: "platform",
    orderBy: { column: "order", ascending: true },
    searchColumns: ["platform"],
    fields: [
      { name: "platform", label: "Platform", type: "text", required: true, inList: true },
      { name: "url", label: "URL", type: "url", required: true, inList: true },
      { name: "active", label: "Active", type: "boolean", inList: true },
      { name: "order", label: "Order", type: "number", min: 0, inList: true },
    ],
  },
  {
    key: "billing-items",
    table: "billing_items",
    label: "Catalog items",
    labelSingular: "Catalog item",
    titleField: "name",
    orderBy: { column: "order", ascending: true },
    searchColumns: ["name", "category", "code", "hsn_sac"],
    fields: [
      { name: "name", label: "Name", type: "text", required: true, inList: true },
      { name: "category", label: "Category", type: "select", required: true, options: CATEGORY_OPTIONS, inList: true },
      { name: "code", label: "Code", type: "text", help: "Stable catalogue key. Leave blank for one-off items." },
      { name: "description", label: "Description", type: "textarea" },
      { name: "unit", label: "Unit", type: "text", inList: true, help: "e.g. page, integration, module, hour, month." },
      { name: "unit_price", label: "Price — India (INR)", type: "number", min: 0, inList: true },
      { name: "unit_price_intl", label: "Price — International (USD)", type: "number", min: 0, inList: true },
      { name: "price_from", label: "Starting price (from)", type: "boolean", help: "Shows the price as a floor that may rise with complexity." },
      { name: "optional", label: "Optional add-on", type: "boolean", inList: true },
      { name: "recurring", label: "Billing cycle", type: "select", required: true, options: RECURRING_OPTIONS_CONFIG, inList: true },
      { name: "tax_rate", label: "Tax rate (%)", type: "number", min: 0, max: 100 },
      { name: "hsn_sac", label: "HSN / SAC", type: "text" },
      { name: "active", label: "Active", type: "boolean", inList: true },
      { name: "order", label: "Order", type: "number", min: 0 },
    ],
  },
  {
    key: "billing-packages",
    table: "billing_packages",
    label: "Package presets",
    labelSingular: "Package preset",
    titleField: "name",
    orderBy: { column: "order", ascending: true },
    searchColumns: ["name", "code", "category"],
    fields: [
      { name: "name", label: "Name", type: "text", required: true, inList: true },
      { name: "code", label: "Code", type: "text", help: "Stable preset key, e.g. pkg-starter-website." },
      {
        name: "category",
        label: "Category",
        type: "select",
        required: true,
        inList: true,
        options: [
          { value: "Package", label: "Package" },
          { value: "Retainer", label: "Retainer" },
          { value: "Maintenance", label: "Maintenance" },
        ],
      },
      { name: "description", label: "Description", type: "textarea" },
      { name: "price_inr", label: "Price — India (INR)", type: "number", min: 0, inList: true },
      { name: "price_intl", label: "Price — International (USD)", type: "number", min: 0, inList: true },
      { name: "price_from", label: "Starting price (from)", type: "boolean" },
      { name: "recurring", label: "Billing cycle", type: "select", required: true, options: RECURRING_OPTIONS_CONFIG, inList: true },
      { name: "includes", label: "Included scope (JSON)", type: "json", help: 'A list of bullets, e.g. ["Up to 5 pages","Basic SEO"]' },
      { name: "badge", label: "Badge", type: "text", help: 'e.g. "Most popular".' },
      { name: "active", label: "Active", type: "boolean", inList: true },
      { name: "order", label: "Order", type: "number", min: 0 },
    ],
  },
  {
    key: "careers",
    table: "job_openings",
    label: "Careers",
    labelSingular: "Job opening",
    titleField: "title",
    orderBy: { column: "order", ascending: true },
    searchColumns: ["title", "slug", "department"],
    fields: [
      { name: "title", label: "Title", type: "text", required: true, inList: true },
      { name: "slug", label: "Slug", type: "slug", required: true, help: "Lowercase, hyphenated. Used in the apply link." },
      {
        name: "employment_type",
        label: "Employment type",
        type: "select",
        required: true,
        inList: true,
        options: [
          { value: "full-time", label: "Full-time" },
          { value: "part-time", label: "Part-time" },
          { value: "internship", label: "Internship" },
          { value: "freelance", label: "Freelance" },
        ],
      },
      { name: "department", label: "Department", type: "text", inList: true },
      { name: "location", label: "Location", type: "text", inList: true },
      { name: "excerpt", label: "Excerpt", type: "textarea", help: "One line shown on the careers card." },
      { name: "description", label: "Description", type: "textarea" },
      { name: "responsibilities", label: "Responsibilities", type: "tags", help: "One bullet per entry." },
      { name: "requirements", label: "Requirements", type: "tags", help: "One bullet per entry." },
      { name: "is_open", label: "Open", type: "boolean", inList: true },
      { name: "order", label: "Order", type: "number", min: 0, inList: true },
    ],
  },
  {
    key: "faqs",
    table: "faqs",
    label: "FAQs",
    labelSingular: "FAQ",
    titleField: "question",
    orderBy: { column: "order", ascending: true },
    searchColumns: ["question", "category"],
    fields: [
      { name: "question", label: "Question", type: "text", required: true, inList: true },
      { name: "answer", label: "Answer", type: "textarea", required: true },
      {
        name: "category",
        label: "Category",
        type: "select",
        required: true,
        inList: true,
        options: [
          { value: "contact", label: "Contact page" },
          { value: "services", label: "Services page" },
          { value: "careers", label: "Careers page" },
        ],
      },
      SITE_FIELD,
      { name: "active", label: "Active", type: "boolean", inList: true },
      { name: "order", label: "Order", type: "number", min: 0, inList: true },
    ],
  },
  {
    key: "meetings",
    table: "meetings",
    label: "Meetings",
    labelSingular: "Meeting",
    titleField: "title",
    orderBy: { column: "created_at", ascending: false },
    searchColumns: ["title", "location"],
    fields: [
      { name: "title", label: "Title", type: "text", required: true, inList: true },
      { name: "agenda", label: "Agenda", type: "textarea", help: "One item per line." },
      {
        name: "cadence",
        label: "Cadence",
        type: "select",
        required: true,
        inList: true,
        options: [
          { value: "weekly", label: "Weekly" },
          { value: "fortnightly", label: "Fortnightly" },
          { value: "once", label: "One-off" },
        ],
      },
      {
        name: "weekday",
        label: "Day",
        type: "number",
        min: 0,
        max: 6,
        inList: true,
        help: "0 = Sunday … 6 = Saturday. Used by recurring cadences.",
      },
      { name: "start_time", label: "Start time", type: "text", required: true, inList: true, help: "24-hour HH:MM." },
      {
        name: "timezone",
        label: "Timezone",
        type: "text",
        required: true,
        help: "IANA name, e.g. Asia/Kolkata. The start time is read in this zone.",
      },
      { name: "duration_minutes", label: "Duration (min)", type: "number", min: 5, max: 480 },
      { name: "starts_on", label: "Date", type: "text", help: "YYYY-MM-DD, for one-off meetings only." },
      { name: "location", label: "Location / link", type: "text", inList: true },
      {
        name: "audience",
        label: "Audience",
        type: "select",
        required: true,
        options: [
          { value: "all", label: "Whole team" },
          { value: "managers", label: "Managers only" },
        ],
      },
      { name: "is_active", label: "Active", type: "boolean", inList: true },
    ],
  },
];

export function getResource(key: string) {
  return RESOURCES.find((resource) => resource.key === key);
}

/** Which permission (or role tier) guards a generic resource. */
export function resourceAccess(key: string): { permission: "website" | "billing.manage" } | { manager: true } {
  if (key === "billing-items" || key === "billing-packages") return { permission: "billing.manage" };
  if (key === "meetings") return { manager: true };
  return { permission: "website" };
}
