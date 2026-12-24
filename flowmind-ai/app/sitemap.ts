import type { MetadataRoute } from "next";
import { BLOG_POSTS } from "@/lib/blog";

export default function sitemap(): MetadataRoute.Sitemap {
  const base = "https://ai-automation-services.io";
  const now = new Date();
  const staticRoutes = [
    "",
    "/features",
    "/pricing",
    "/tools",
    "/blog",
    "/about",
    "/contact",
    "/changelog",
    "/privacy",
    "/terms",
    "/login",
    "/signup",
  ].map((path) => ({
    url: base + path,
    lastModified: now,
    changeFrequency: path === "" ? "weekly" as const : "monthly" as const,
    priority: path === "" ? 1 : path === "/features" || path === "/pricing" || path === "/tools" ? 0.9 : 0.7,
  }));

  const posts = BLOG_POSTS.map((post) => ({
    url: base + "/blog/" + post.slug,
    lastModified: new Date(post.date),
    changeFrequency: "monthly" as const,
    priority: 0.8,
  }));

  return [...staticRoutes, ...posts];
}
